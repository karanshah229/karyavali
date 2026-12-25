/**
 * Linked tasks (glossary; data model "mirror", M3: J11, C9; ux-spec 12A.2,
 * E42–E49). A Linked task is a card in your project that shows a task from
 * another project (the "original") and stays up to date. Never say "link",
 * "mirror" or "source" on screen.
 *
 * Storage: projects/{holderProjectId}/tasks/{mirrorDocId(srcP, srcT)} with
 * `kind: 'mirror'`. The deterministic id keeps one Linked task per original
 * per project ("Already here").
 *
 * Who writes what:
 * - The app creates it with `buildMirror` (works offline, provisional
 *   snapshot from the cache). Rules: Owner/Member of the holder project, the
 *   original readable by the caller, not itself a Linked task, another
 *   project. The adder is `creatorId` and is the access anchor (A46).
 * - The app may then change only placement (`placeMirror`: column + order),
 *   `archived` and the soft delete (`removeMirror`, "Remove from {project}").
 *   While live, it may sit only in statuses of the original's status type
 *   (`mirrorAllowedColumns`); a stopped one may sit anywhere.
 * - The Function (onTaskWrite) overwrites the snapshot, checks access on
 *   create and restore (refused: soft delete with serverNote `mirror_denied`;
 *   a second Linked task of the same original in the project:
 *   `mirror_duplicate`), follows the original's status type (moves the card
 *   to the first status of the new type, serverNote `mirror_synced`), stops
 *   it (`linkState: 'frozen'`, `frozenReason`, `frozenAt`) when the original
 *   is deleted or the adder loses access, and resumes it automatically.
 *   It keeps `mirrorCount` on the original.
 *
 * Mirror docs keep `assigneeIds: []`, `responsibleIds: []`, `tagIds: []`,
 * `priority: null`, `dueAt: null`, so My Tasks, reminders, the digest and
 * people/tag filters skip them with no special case. Show the due date from
 * `snapshot.dueAt` / `snapshot.dueDate`.
 */
import { serverTimeOr, stampPatch, type Patch, type ServerTimeMarker } from './contracts';
import { dueDateOf } from './dates';
import { shortTaskId } from './paths';
import type {
  Column,
  DeletedColumn,
  FrozenReason,
  LinkState,
  MirrorSnapshot,
  PersonId,
  ProjectId,
  Role,
  StatusCategory,
  Task,
  TaskId,
  TaskSource,
} from './types';
import { ContractError, sortColumns } from './validation';

const PREFIX = 'mirror_';
const SEP = '__';

/** Doc id of the Linked task of (sourceProjectId, sourceTaskId) in any holder project. */
export function mirrorDocId(sourceProjectId: ProjectId, sourceTaskId: TaskId): string {
  if (!sourceProjectId || !sourceTaskId || /[/]/.test(sourceProjectId + sourceTaskId))
    throw new ContractError('invalid', 'source');
  return `${PREFIX}${sourceProjectId}${SEP}${sourceTaskId}`;
}

/** The original named by a Linked task's id, or null for other ids. */
export function parseMirrorDocId(id: string): TaskSource | null {
  if (!id.startsWith(PREFIX)) return null;
  const rest = id.slice(PREFIX.length);
  const i = rest.indexOf(SEP);
  if (i <= 0 || i + SEP.length >= rest.length) return null;
  return { projectId: rest.slice(0, i), taskId: rest.slice(i + SEP.length) };
}

export function isMirror(task: { kind?: unknown } | null | undefined): boolean {
  return task?.kind === 'mirror';
}

/** Fields of the original whose change refreshes its Linked tasks. */
export const MIRROR_SOURCE_FIELDS = [
  'title',
  'columnId',
  'statusCategory',
  'dueAt',
  'dueHasTime',
  'dueDate',
  'number',
  'archived',
  'deletedAt',
] as const;

/** Project fields that show on its tasks' Linked tasks (name, colour, key, archived). */
export const MIRROR_PROJECT_FIELDS = ['name', 'color', 'key', 'archived', 'columns'] as const;

type SourceTaskForSnapshot<TS> = Pick<Task<TS>, 'title' | 'columnId' | 'statusCategory'> &
  Partial<Pick<Task<TS>, 'dueAt' | 'dueHasTime' | 'dueDate' | 'number' | 'archived'>>;

interface SourceProjectForSnapshot {
  name: string;
  key: string;
  color?: string | null;
  archived?: boolean;
  columns: readonly Column[];
  deletedColumns?: Record<string, DeletedColumn>;
}

/** The status name of a column (deleted Statuses keep their name). */
function statusLabel(project: SourceProjectForSnapshot, columnId: string): string | null {
  return (
    project.columns.find((c) => c.id === columnId)?.name ??
    project.deletedColumns?.[columnId]?.name ??
    null
  );
}

/** What the Linked task shows of the original (E42). Used by the Function and offline by the app. */
export function mirrorSnapshot<TS>(
  source: SourceTaskForSnapshot<TS>,
  project: SourceProjectForSnapshot,
  now: TS,
): MirrorSnapshot<TS> {
  const dueAt = source.dueAt ?? null;
  const dueHasTime = dueAt !== null && source.dueHasTime === true;
  return {
    title: source.title,
    statusLabel: statusLabel(project, source.columnId) ?? '',
    statusCategory: source.statusCategory,
    dueAt,
    dueHasTime,
    dueDate:
      dueAt === null ? null : dueDateOf({ dueAt, dueHasTime, dueDate: source.dueDate ?? null }),
    shortId: shortTaskId(project.key, source.number ?? null),
    projectName: project.name,
    projectColor: project.color ?? null,
    archived: source.archived === true || project.archived === true,
    updatedAt: now,
  };
}

/**
 * Where a Linked task sits for an original of this status type: the first
 * status of that type in the holder project, else its first Not started
 * status (A44).
 */
export function mirrorTargetColumn(
  columns: readonly Column[],
  category: StatusCategory,
): Column | null {
  const sorted = sortColumns(columns);
  return (
    sorted.find((c) => c.category === category) ??
    sorted.find((c) => c.category === 'open') ??
    sorted[0] ??
    null
  );
}

type MirrorPlacementState = {
  linkState?: LinkState | null;
  snapshot?: Pick<MirrorSnapshot<unknown>, 'statusCategory'> | null;
};

/**
 * Statuses a Linked task may be moved to: while live, those of the original's
 * type (or the A44 fallback when the project has none); when stopped, any.
 */
export function mirrorAllowedColumns(
  columns: readonly Column[],
  mirror: MirrorPlacementState,
): Column[] {
  const sorted = sortColumns(columns);
  if (mirror.linkState === 'frozen' || !mirror.snapshot) return sorted;
  const same = sorted.filter((c) => c.category === mirror.snapshot?.statusCategory);
  if (same.length > 0) return same;
  const target = mirrorTargetColumn(sorted, mirror.snapshot.statusCategory);
  return target ? [target] : [];
}

export function mirrorPlacementAllowed(
  columns: readonly Column[],
  mirror: MirrorPlacementState,
  columnId: string,
): boolean {
  return mirrorAllowedColumns(columns, mirror).some((c) => c.id === columnId);
}

export interface NewMirrorInput<TS> {
  /** The project the Linked task goes into, and its Statuses. */
  holderProjectId: ProjectId;
  holderProject: { columns: readonly Column[] };
  /** The original (if the picked task is itself a Linked task, pass its original: `originalOf`). */
  source: TaskSource;
  sourceTask: SourceTaskForSnapshot<TS> & { kind?: string };
  sourceProject: SourceProjectForSnapshot;
  /** Order key in the target status (append: keyBetween(last, null)). */
  order: string;
  actorId: PersonId;
}

/**
 * A new Linked task (T15 "Add to another project", T17 "Add a task from
 * another project"). Write with `setDoc(doc(db, paths.task(holderProjectId,
 * id)), task)`. Works offline; the Function replaces the snapshot on sync.
 */
export function buildMirror<TS = ServerTimeMarker>(
  input: NewMirrorInput<TS>,
  now?: TS,
): { id: string; task: Task<TS> } {
  const t = serverTimeOr(now);
  if (!input.actorId) throw new ContractError('required', 'creatorId');
  if (input.sourceTask.kind === 'mirror') throw new ContractError('not_allowed', 'source');
  if (input.source.projectId === input.holderProjectId)
    throw new ContractError('not_allowed', 'holderProjectId');
  if (typeof input.order !== 'string' || !input.order) throw new ContractError('required', 'order');
  const snapshot = mirrorSnapshot(input.sourceTask, input.sourceProject, t);
  const column = mirrorTargetColumn(input.holderProject.columns, snapshot.statusCategory);
  if (!column) throw new ContractError('unknown_column', 'columnId');
  return {
    id: mirrorDocId(input.source.projectId, input.source.taskId),
    task: {
      kind: 'mirror',
      title: snapshot.title,
      description: '',
      columnId: column.id,
      statusCategory: column.category,
      order: input.order,
      priority: null,
      tagIds: [],
      assigneeIds: [],
      responsibleIds: [],
      completion: { mode: 'any', doneBy: {} },
      creatorId: input.actorId,
      startAt: null,
      startHasTime: false,
      dueAt: null,
      dueHasTime: false,
      parentId: null,
      ancestorIds: [],
      checklist: [],
      archived: false,
      deletedAt: null,
      createdAt: t,
      updatedAt: t,
      lastModifiedBy: input.actorId,
      source: { projectId: input.source.projectId, taskId: input.source.taskId },
      linkState: 'live',
      snapshot,
    },
  };
}

/**
 * Move a Linked task to another of your statuses or reorder it (card drag,
 * "Move to…", placement pill). Throws `not_allowed` for a status the original's
 * type does not allow while it is live.
 */
export function placeMirror<TS = ServerTimeMarker>(
  input: {
    holderProject: { columns: readonly Column[] };
    mirror: MirrorPlacementState;
    columnId: string;
    order: string;
    actorId: PersonId;
  },
  now?: TS,
): Patch<TS> {
  const column = input.holderProject.columns.find((c) => c.id === input.columnId);
  if (!column) throw new ContractError('unknown_column', 'columnId');
  if (!mirrorPlacementAllowed(input.holderProject.columns, input.mirror, column.id))
    throw new ContractError('not_allowed', 'columnId');
  if (typeof input.order !== 'string' || !input.order) throw new ContractError('required', 'order');
  return stampPatch(input.actorId, serverTimeOr(now), {
    columnId: column.id,
    statusCategory: column.category,
    order: input.order,
  });
}

/** "Remove from {project}" (soft delete; Owners and Members can restore it from Deleted tasks). */
export function removeMirror<TS = ServerTimeMarker>(actorId: PersonId, now?: TS): Patch<TS> {
  const t = serverTimeOr(now);
  return stampPatch(actorId, t, { deletedAt: t });
}

/** Archive or unarchive a Linked task in your project. */
export function setMirrorArchived<TS = ServerTimeMarker>(
  actorId: PersonId,
  archived: boolean,
  now?: TS,
): Patch<TS> {
  return stampPatch(actorId, serverTimeOr(now), { archived });
}

/** The original a picked task stands for: itself, or a Linked task's original (T17). */
export function originalOf(
  projectId: ProjectId,
  taskId: TaskId,
  task: { kind?: unknown; source?: TaskSource | null },
): TaskSource {
  return task.kind === 'mirror' && task.source ? task.source : { projectId, taskId };
}

/** Why a Linked task can't be added here (T15/T17 row states), or null when it can. */
export function linkedTaskBlocker(input: {
  sourceProjectId: ProjectId;
  holderProjectId: ProjectId;
  /** The caller's role in the holder project (null = not a member). */
  holderRole: Role | null;
  holderArchived: boolean;
  /** A live Linked task of this original is already in the holder project. */
  alreadyThere: boolean;
}): 'own_project' | 'not_editor' | 'archived' | 'already_here' | null {
  if (input.sourceProjectId === input.holderProjectId) return 'own_project';
  if (input.holderRole !== 'owner' && input.holderRole !== 'member') return 'not_editor';
  if (input.holderArchived) return 'archived';
  if (input.alreadyThere) return 'already_here';
  return null;
}

/**
 * Show T18 ("Show this task in {project}?")? Once per account
 * (`prefs.seen.linkedTaskWarning`), never for the Personal project or a
 * project with fewer than 2 members (pending included).
 */
export function needsLinkedTaskWarning(input: {
  seenWarning: boolean;
  holderPersonal: boolean;
  holderMemberCount: number;
}): boolean {
  return !input.seenWarning && !input.holderPersonal && input.holderMemberCount >= 2;
}

/**
 * Should a Linked task be live or stopped, and why (E43, A46)? The adder's
 * access is checked against the original's project members and its
 * assignees / responsible people.
 */
export function mirrorLinkState(input: {
  sourceExists: boolean;
  sourceDeleted: boolean;
  adderCanSee: boolean;
}): { linkState: LinkState; frozenReason: FrozenReason | null } {
  if (!input.sourceExists || input.sourceDeleted)
    return { linkState: 'frozen', frozenReason: 'deleted' };
  if (!input.adderCanSee) return { linkState: 'frozen', frozenReason: 'no_access' };
  return { linkState: 'live', frozenReason: null };
}

/** Can this person see this task (project member, assignee or responsible)? */
export function canSeeTaskDoc(
  personId: PersonId,
  task: { assigneeIds?: readonly string[] | null; responsibleIds?: readonly string[] | null },
  projectMemberIds: readonly string[],
): boolean {
  return (
    projectMemberIds.includes(personId) ||
    (task.assigneeIds ?? []).includes(personId) ||
    (task.responsibleIds ?? []).includes(personId)
  );
}
