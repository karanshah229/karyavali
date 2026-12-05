/**
 * Relations (M2: C2, C3, C10; glossary "Relations"): blocked by, blocks,
 * relates to (and clones / cloned by for Copy, M3).
 *
 * Storage: projects/{p}/tasks/{t}/links/{relationId}, one doc per pair of
 * tasks on each side, id = `relationDocId(otherProjectId, otherTaskId)`, so a
 * pair has at most one relation and re-adding is idempotent.
 *
 * The app writes ONE side (the task the user is on) with `setDoc`:
 *   const { id, relation } = buildRelation({...});
 *   setDoc(doc(db, paths.link(projectId, taskId, id)), relation);
 * onRelationWrite then writes the inverse on the other task (so both show
 * it), records History on both tasks, and maintains on the blocked task:
 * `blockedByIds` (live "blocked by" relations), `openBlockerIds` (those not
 * done and not deleted) and `openBlockerCount`. A task is Blocked while
 * `openBlockerCount > 0` and it is not done (`isBlocked`).
 *
 * Owners and members add and remove relations; both tasks must be readable
 * by the caller (cross-project relations are allowed).
 * Removing is a soft delete (`removeRelation`), changing the type is
 * `changeRelationType`; the inverse follows.
 */
import { stampPatch, serverTimeOr, type Patch, type ServerTimeMarker } from './contracts';
import type { PersonId, ProjectId, Relation, RelationType, StatusCategory, TaskId } from './types';
import { RELATION_TYPES } from './types';
import { ContractError } from './validation';

/** The type stored on the other task. */
export function inverseRelation(type: RelationType): RelationType {
  switch (type) {
    case 'blocked_by':
      return 'blocks';
    case 'blocks':
      return 'blocked_by';
    case 'clones':
      return 'cloned_by';
    case 'cloned_by':
      return 'clones';
    default:
      return 'relates_to';
  }
}

export function isRelationType(v: unknown): v is RelationType {
  return (RELATION_TYPES as readonly unknown[]).includes(v);
}

/** Relation types the Add relation sheet (T12) offers. Clones are made by Copy (M3). */
export const USER_RELATION_TYPES = [
  'blocked_by',
  'blocks',
  'relates_to',
] as const satisfies readonly RelationType[];

/** Section order and headers for the RELATIONS section of T3 (ux-spec T3). */
export const RELATION_GROUPS: readonly { type: RelationType; label: string }[] = [
  { type: 'blocked_by', label: 'Blocked by' },
  { type: 'blocks', label: 'Blocks' },
  { type: 'relates_to', label: 'Relates to' },
  { type: 'cloned_by', label: 'Cloned from' },
  { type: 'clones', label: 'Cloned as' },
];

const SEP = '__';

/** Doc id of the relation to (otherProjectId, otherTaskId) on a task. */
export function relationDocId(otherProjectId: ProjectId, otherTaskId: TaskId): string {
  if (!otherProjectId || !otherTaskId || otherProjectId.includes('/') || otherTaskId.includes('/'))
    throw new ContractError('invalid', 'otherTaskId');
  return `${otherProjectId}${SEP}${otherTaskId}`;
}

export interface NewRelationInput {
  projectId: ProjectId;
  taskId: TaskId;
  type: RelationType;
  otherProjectId: ProjectId;
  otherTaskId: TaskId;
  actorId: PersonId;
}

/** The relation doc (and its id) for the task the user is on. */
export function buildRelation<TS = ServerTimeMarker>(
  input: NewRelationInput,
  now?: TS,
): { id: string; relation: Relation<TS> } {
  const t = serverTimeOr(now);
  if (!isRelationType(input.type)) throw new ContractError('invalid', 'type');
  if (!input.actorId) throw new ContractError('required', 'lastModifiedBy');
  if (input.projectId === input.otherProjectId && input.taskId === input.otherTaskId)
    throw new ContractError('self_relation', 'otherTaskId');
  return {
    id: relationDocId(input.otherProjectId, input.otherTaskId),
    relation: {
      type: input.type,
      otherProjectId: input.otherProjectId,
      otherTaskId: input.otherTaskId,
      createdBy: input.actorId,
      createdAt: t,
      deletedAt: null,
      updatedAt: t,
      lastModifiedBy: input.actorId,
    },
  };
}

/** Re-add a removed relation, or change its type (`updateDoc` on the existing doc). */
export function changeRelationType<TS = ServerTimeMarker>(
  type: RelationType,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (!isRelationType(type)) throw new ContractError('invalid', 'type');
  return stampPatch(actorId, serverTimeOr(now), { type, deletedAt: null });
}

/** Remove a relation (soft delete; the inverse is removed by the Function). */
export function removeRelation<TS = ServerTimeMarker>(actorId: PersonId, now?: TS): Patch<TS> {
  const t = serverTimeOr(now);
  return stampPatch(actorId, t, { deletedAt: t });
}

/** True while the task shows the Blocked badge. Done tasks never show it (F3). */
export function isBlocked(task: {
  statusCategory: StatusCategory;
  openBlockerCount?: number | null;
}): boolean {
  return task.statusCategory !== 'done' && (task.openBlockerCount ?? 0) > 0;
}

/** Does a blocker with this state still block? (not done and not deleted) */
export function isOpenBlocker(blocker: {
  statusCategory?: string | null;
  deletedAt?: unknown;
}): boolean {
  return blocker.statusCategory !== 'done' && blocker.deletedAt == null;
}

/** Live relations grouped for display, in RELATION_GROUPS order. */
export function groupRelations<R extends Pick<Relation<unknown>, 'type' | 'deletedAt'>>(
  relations: readonly R[],
): { type: RelationType; label: string; items: R[] }[] {
  return RELATION_GROUPS.map((g) => ({
    ...g,
    items: relations.filter((r) => r.type === g.type && r.deletedAt == null),
  })).filter((g) => g.items.length > 0);
}
