import { relationDocId, type RelationType } from '@karyavali/shared';

import type { RelationDoc } from '@/data/collab-mappers';
import type { TaskDoc } from '@/data/types';

/** Pure helpers for the Relations section and T12 Add relation (ux-spec 12.4.4, 12.7). */

export type UserRelationType = 'blocked_by' | 'blocks' | 'relates_to';

export type Unavailable = { reason: 'self' } | { reason: 'related' } | { reason: 'loop' };

/**
 * Why `candidate` cannot be picked in T12, or null when it can: this task itself, already
 * related (a live relation exists), or a direct loop in Blocked by / Blocks.
 */
export function relationUnavailable(
  task: Pick<TaskDoc, 'projectId' | 'id' | 'blockedByIds'>,
  candidate: Pick<TaskDoc, 'projectId' | 'id' | 'blockedByIds'>,
  type: UserRelationType,
  relations: readonly Pick<RelationDoc, 'id' | 'deletedAt'>[],
): Unavailable | null {
  if (candidate.projectId === task.projectId && candidate.id === task.id) return { reason: 'self' };
  const id = relationDocId(candidate.projectId, candidate.id);
  if (relations.some((r) => r.id === id && r.deletedAt == null)) return { reason: 'related' };
  // "This is blocked by X" loops when X already waits for this task, and the other way round.
  if (type === 'blocked_by' && (candidate.blockedByIds ?? []).includes(task.id))
    return { reason: 'loop' };
  if (type === 'blocks' && (task.blockedByIds ?? []).includes(candidate.id))
    return { reason: 'loop' };
  return null;
}

/** The existing (possibly removed) relation doc to `candidate`, to re-use on re-add. */
export function existingRelation<R extends Pick<RelationDoc, 'id'>>(
  relations: readonly R[],
  candidate: Pick<TaskDoc, 'projectId' | 'id'>,
): R | null {
  const id = relationDocId(candidate.projectId, candidate.id);
  return relations.find((r) => r.id === id) ?? null;
}

/** M3: "Clones" (on the copy) and "Cloned by" (on the original) follow "Relates to" (12A.8). */
export type RelationGroupKey = UserRelationType | 'clones' | 'cloned_by';
const GROUP_ORDER: readonly RelationGroupKey[] = [
  'blocked_by',
  'blocks',
  'relates_to',
  'clones',
  'cloned_by',
];

/**
 * Live relations in the T3 groups (empty groups omitted). Done tasks sort last; other order
 * is the creation order. `isDone(relation)` tells whether the other task is done (unknown = false).
 */
export function relationGroups<R extends Pick<RelationDoc, 'type' | 'deletedAt'>>(
  relations: readonly R[],
  isDone: (relation: R) => boolean,
): { type: RelationGroupKey; items: R[] }[] {
  return GROUP_ORDER.map((type) => ({
    type,
    items: relations
      .filter((r) => r.type === type && r.deletedAt == null)
      .map((r, i) => ({ r, i, done: isDone(r) }))
      .sort((a, b) => Number(a.done) - Number(b.done) || a.i - b.i)
      .map((x) => x.r),
  })).filter((g) => g.items.length > 0);
}

export function isUserRelationType(t: RelationType): t is UserRelationType {
  return t === 'blocked_by' || t === 'blocks' || t === 'relates_to';
}
