/**
 * Pure Linked task (mirror) decisions (M3, ux-spec 12A.2, E43–E49). No
 * Firebase imports; ./service.ts does the I/O.
 */
import {
  canSeeTaskDoc,
  mirrorLinkState,
  mirrorPlacementAllowed,
  mirrorSnapshot,
  mirrorTargetColumn,
  type Column,
  type DeletedColumn,
  type FrozenReason,
  type StatusCategory,
} from '@karyavali/shared';
import { valuesEqual } from '../lib/equality';
import type { DocData } from '../audit/diff';
import { projectInfo } from '../tasks/integrity';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Can the adder (the Linked task's creator) see the original? (A46) */
export function adderCanSee(
  adderId: unknown,
  source: DocData | null,
  sourceProject: DocData | null,
): boolean {
  if (typeof adderId !== 'string' || !adderId || !source) return false;
  return canSeeTaskDoc(
    adderId,
    { assigneeIds: strings(source.assigneeIds), responsibleIds: strings(source.responsibleIds) },
    strings(sourceProject?.memberIds),
  );
}

/** Why a new (or restored) Linked task is refused on sync, or null when it may stay. */
export function mirrorRefusal(input: {
  holderProjectId: string;
  mirror: DocData;
  source: DocData | null;
  sourceProject: DocData | null;
}): 'missing' | 'linked' | 'same_project' | 'no_access' | null {
  const src = input.mirror.source as { projectId?: unknown } | undefined;
  if (!input.source || isSet(input.source.movedTo) || isSet(input.source.deletedAt))
    return 'missing';
  if (input.source.kind === 'mirror') return 'linked';
  if (src?.projectId === input.holderProjectId) return 'same_project';
  if (!adderCanSee(input.mirror.creatorId, input.source, input.sourceProject)) return 'no_access';
  return null;
}

/** The snapshot without its timestamp, to compare. */
function snapshotContent(s: unknown): unknown {
  if (!s || typeof s !== 'object') return null;
  const rest: Record<string, unknown> = { ...(s as Record<string, unknown>) };
  delete rest.updatedAt;
  return rest;
}

export interface MirrorRefresh {
  /** Fields to write on the Linked task (server write), or null. */
  update: Record<string, unknown> | null;
  /** It stopped updating in this refresh (Inbox row to the adder). */
  froze: FrozenReason | null;
  resumed: boolean;
  /** live after the refresh (for mirrorCount and notifications). */
  live: boolean;
}

/**
 * Bring a Linked task in step with its original: stop it (last values kept)
 * when the original is gone or the adder lost access, resume it when that
 * clears, refresh the snapshot and title, and follow a change of the
 * original's status type to the first status of that type here (E44).
 * Deleted Linked tasks are only stopped / resumed, never moved.
 */
export function planMirrorRefresh(input: {
  mirror: DocData;
  source: DocData | null;
  sourceProject: DocData | null;
  holderColumns: readonly Column[];
  now: unknown;
}): MirrorRefresh {
  const { mirror, source, sourceProject, now } = input;
  const state = mirrorLinkState({
    sourceExists: !!source && !isSet(source.movedTo) && !!sourceProject,
    sourceDeleted: !!source && isSet(source.deletedAt),
    adderCanSee: adderCanSee(mirror.creatorId, source, sourceProject),
  });
  const wasLive = mirror.linkState !== 'frozen';
  const update: Record<string, unknown> = {};
  if (state.linkState === 'frozen') {
    if (wasLive || mirror.frozenReason !== state.frozenReason) {
      update.linkState = 'frozen';
      update.frozenReason = state.frozenReason;
      if (wasLive) update.frozenAt = now;
    }
    return {
      update: Object.keys(update).length ? update : null,
      froze: wasLive ? state.frozenReason : null,
      resumed: false,
      live: false,
    };
  }
  const project = projectInfo(sourceProject);
  const snapshot = mirrorSnapshot(
    source as unknown as Parameters<typeof mirrorSnapshot>[0],
    {
      name: typeof sourceProject?.name === 'string' ? sourceProject.name : '',
      key: typeof sourceProject?.key === 'string' ? sourceProject.key : '',
      color: (sourceProject?.color as string | null | undefined) ?? null,
      archived: sourceProject?.archived === true,
      columns: project.columns,
      deletedColumns: project.deletedColumns as Record<string, DeletedColumn>,
    },
    now,
  );
  if (!valuesEqual(snapshotContent(mirror.snapshot), snapshotContent(snapshot)))
    update.snapshot = snapshot;
  if (mirror.title !== snapshot.title) update.title = snapshot.title;
  if (!wasLive) {
    update.linkState = 'live';
    update.frozenReason = null;
    update.frozenAt = null;
  }
  if (!isSet(mirror.deletedAt)) {
    const placement = planMirrorPlacement(
      { ...mirror, linkState: 'live', snapshot },
      input.holderColumns,
      (mirror.snapshot as { statusCategory?: StatusCategory } | undefined)?.statusCategory ?? null,
    );
    if (placement)
      Object.assign(update, placement, { serverNote: { code: 'mirror_synced', at: now } });
  }
  return {
    update: Object.keys(update).length ? update : null,
    froze: null,
    resumed: !wasLive,
    live: true,
  };
}

/**
 * Where a live Linked task must move, or null: to the first status of the
 * original's type when that type changed (from `previousCategory`), or when
 * its current status isn't allowed (A44). Stopped ones stay where they are.
 */
export function planMirrorPlacement(
  mirror: DocData,
  holderColumns: readonly Column[],
  previousCategory: StatusCategory | null,
): { columnId: string; statusCategory: StatusCategory } | null {
  if (mirror.linkState === 'frozen') return null;
  const snap = mirror.snapshot as { statusCategory?: StatusCategory } | undefined;
  const category = snap?.statusCategory;
  if (!category || holderColumns.length === 0) return null;
  const target = mirrorTargetColumn(holderColumns, category);
  if (!target) return null;
  const columnId = typeof mirror.columnId === 'string' ? mirror.columnId : '';
  const typeChanged = previousCategory !== null && previousCategory !== category;
  const allowed = mirrorPlacementAllowed(
    holderColumns,
    { linkState: 'live', snapshot: { statusCategory: category } },
    columnId,
  );
  if ((typeChanged || !allowed) && target.id !== columnId)
    return { columnId: target.id, statusCategory: target.category };
  return null;
}

/** statusCategory must equal the column's type (mirrors are skipped by planTaskFixes). */
export function mirrorCategoryFix(
  mirror: DocData,
  holderColumns: readonly Column[],
): StatusCategory | null {
  const col = holderColumns.find((c) => c.id === mirror.columnId);
  return col && col.category !== mirror.statusCategory ? col.category : null;
}
