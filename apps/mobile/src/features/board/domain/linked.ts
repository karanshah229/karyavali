/**
 * Linked tasks on the phone (ux-spec 12A.2, 12A.6): what a card, row and T3 show of the original,
 * where it may be placed, and the stopped / archived states. Pure, unit-tested (linked.test.ts).
 * The shared contract is packages/shared mirrors.ts.
 */
import {
  mirrorAllowedColumns,
  type Column,
  type MirrorSnapshot,
  type StatusCategory,
  type TaskSource,
  type TimestampLike,
} from '@karyavali/shared';

import { formatDueDate, taskDueMs } from '@/data/dates';
import type { TaskDoc } from '@/data/types';
import { fmt, plural } from '@/i18n';

import { LS } from '../m3-strings';
import { BS } from '../strings';

type LinkedFields = Pick<TaskDoc, 'kind'> &
  Partial<Pick<TaskDoc, 'snapshot' | 'linkState' | 'frozenReason' | 'frozenAt' | 'source'>>;

export const isLinked = (task: Pick<TaskDoc, 'kind'> | null | undefined): boolean =>
  task?.kind === 'mirror';

export function snapshotOf(task: LinkedFields): MirrorSnapshot<TimestampLike> | null {
  return task.kind === 'mirror' && task.snapshot ? task.snapshot : null;
}

export const isStopped = (task: LinkedFields): boolean =>
  task.kind === 'mirror' && task.linkState === 'frozen';

/**
 * Statuses a Linked task may go to (card drag, "Move to…", placement pill): the original's type
 * while live, any when stopped. Null for ordinary tasks (no limit).
 */
export function allowedColumnIds(columns: readonly Column[], task: LinkedFields): string[] | null {
  if (task.kind !== 'mirror') return null;
  return mirrorAllowedColumns(columns, {
    linkState: task.linkState ?? null,
    snapshot: task.snapshot ?? null,
  }).map((c) => c.id);
}

/** The card / row meta text: "Work · Review", "Archived in Work" or "No longer updated". */
export function linkedMetaText(task: LinkedFields): string {
  if (isStopped(task)) return LS.linked.stopped;
  const s = snapshotOf(task);
  if (!s) return LS.linked.stopped;
  if (s.archived) return fmt(LS.linked.archivedIn, { project: s.projectName });
  return fmt(LS.linked.meta, { project: s.projectName, status: s.statusLabel });
}

export type LinkedInfo = {
  /** Meta row text (layers icon + this). */
  meta: string;
  stopped: boolean;
  archived: boolean;
  projectName: string;
  statusLabel: string;
  statusCategory: StatusCategory;
  shortId: string | null;
  source: TaskSource | null;
};

export function linkedInfo(task: LinkedFields): LinkedInfo | null {
  if (task.kind !== 'mirror') return null;
  const s = snapshotOf(task);
  return {
    meta: linkedMetaText(task),
    stopped: isStopped(task),
    archived: s?.archived === true,
    projectName: s?.projectName ?? '',
    statusLabel: s?.statusLabel ?? '',
    statusCategory: s?.statusCategory ?? 'open',
    shortId: s?.shortId ?? null,
    source: task.source ?? null,
  };
}

/**
 * Screen-reader label (12A.6): "Linked task from Work. Buy router. Review in Work. Doing here.
 * Due Friday." Stopped: "… No longer updated."
 */
export function linkedLabel(
  task: LinkedFields & Pick<TaskDoc, 'title' | 'dueAt' | 'dueHasTime' | 'dueDate'>,
  hereStatus: string,
  nowMs: number,
  extra: readonly (string | null)[] = [],
): string {
  const s = snapshotOf(task);
  const project = s?.projectName ?? '';
  const parts = [
    fmt(LS.linked.rowLabel, {
      project,
      title: task.title,
      status: s?.statusLabel ?? '',
      here: hereStatus,
    }),
  ];
  const due = taskDueMs(task);
  if (due != null) parts.push(fmt(LS.linked.rowDue, { date: formatDueDate(due, nowMs) }));
  if (s?.archived && !isStopped(task)) parts.push(`${fmt(LS.linked.archivedIn, { project })}.`);
  if (isStopped(task)) parts.push(`${LS.linked.stopped}.`);
  for (const e of extra) if (e) parts.push(`${e}.`);
  return parts.join(' ');
}

/** True when this person is a member of the original's project (cheap "can see the original"). */
export function canSeeOriginalByMembership(
  task: LinkedFields,
  myProjectIds: ReadonlySet<string>,
): boolean {
  return !!task.source && myProjectIds.has(task.source.projectId);
}

/** Header note for a stopped Linked task (12A.6 states), or null while live. */
export function frozenNote(
  task: LinkedFields & Pick<TaskDoc, 'creatorId'>,
  ctx: { viewerId: string | null; nameOf(id: string): string; formatDate(ms: number): string },
): string | null {
  if (!isStopped(task)) return null;
  const at = task.frozenAt?.toMillis?.() ?? null;
  const date = at != null ? ctx.formatDate(at) : '';
  if (task.frozenReason === 'no_access') {
    if (task.creatorId === ctx.viewerId) return fmt(LS.linked.frozenNoAccessYou, { date });
    return fmt(LS.linked.frozenNoAccessName, { date, name: ctx.nameOf(task.creatorId) });
  }
  return fmt(LS.linked.frozenDeleted, { date });
}

/** "Also shown in {n} other projects" on the original's T3 footer, or null. */
export function alsoShownText(task: Pick<TaskDoc, 'kind' | 'mirrorCount'>): string | null {
  const n = task.kind === 'mirror' ? 0 : (task.mirrorCount ?? 0);
  if (n <= 0) return null;
  return plural(n, { one: LS.linked.alsoShownOne, other: LS.linked.alsoShown });
}

/** Extra sentence for the original's delete alert, or null. */
export function originalDeleteNote(task: Pick<TaskDoc, 'kind' | 'mirrorCount'>): string | null {
  const n = task.kind === 'mirror' ? 0 : (task.mirrorCount ?? 0);
  if (n <= 0) return null;
  return plural(n, { one: LS.linked.originalDeleteNoteOne, other: LS.linked.originalDeleteNote });
}

/** Sync refused on create (serverNote mirror_denied / mirror_duplicate). */
export function wasRefused(task: Pick<TaskDoc, 'kind' | 'serverNote' | 'deletedAt'>): boolean {
  const code = task.serverNote?.code;
  return task.kind === 'mirror' && (code === 'mirror_denied' || code === 'mirror_duplicate');
}

/** Title above a Linked task's allowed statuses: "Follows the original: Review" (D5). */
export function followsStatusTitle(
  task: Pick<LinkedFields, 'snapshot'> | null | undefined,
): string {
  const label = task?.snapshot?.statusLabel || BS.status[task?.snapshot?.statusCategory ?? 'open'];
  return fmt(LS.linked.followsStatus, { status: label });
}
