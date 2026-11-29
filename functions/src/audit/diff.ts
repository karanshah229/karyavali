/**
 * Pure audit diff: turn a before/after pair of documents into History
 * entries. No Firebase imports, so it is unit-tested directly.
 */
import {
  AUDITED_TASK_FIELDS,
  computeResponsibleIds,
  isTaskComplete,
  type AuditActorKind,
  type AuditEventType,
  type Completion,
} from '@karyavali/shared';
import { toStorable, valuesEqual } from '../lib/equality';

/** An audit event before `at` and the actor are stamped on it. */
export interface AuditDraft {
  type: AuditEventType;
  field: string | null;
  old: unknown;
  new: unknown;
  meta: Record<string, unknown> | null;
}

export type DocData = Record<string, unknown>;

function draft(
  type: AuditEventType,
  field: string | null,
  oldValue: unknown,
  newValue: unknown,
  meta: Record<string, unknown> | null = null,
): AuditDraft {
  return {
    type,
    field,
    old: toStorable(oldValue),
    new: toStorable(newValue),
    meta: meta ? (toStorable(meta) as Record<string, unknown>) : null,
  };
}

function get(doc: DocData, path: string): unknown {
  let cur: unknown = doc;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function doneByKeys(doc: DocData): string[] {
  const doneBy = get(doc, 'completion.doneBy');
  return doneBy && typeof doneBy === 'object' ? Object.keys(doneBy) : [];
}

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function taskComplete(doc: DocData): boolean {
  const completion = doc.completion as Partial<Completion<unknown>> | undefined;
  return isTaskComplete(
    { mode: completion?.mode === 'all' ? 'all' : 'any', doneBy: completion?.doneBy ?? {} },
    stringArray(doc.assigneeIds),
  );
}

/**
 * History entries for a task write.
 *
 * Not audited on purpose: `order` (reordering inside a status), derived or
 * server-maintained fields (`statusCategory`, `number`, `responsibleIds`,
 * `ancestorIds`, `openBlockerCount`, `openBlockerIds`, `blockedByIds`, `timeLoggedMinutes`, `snapshot`,
 * `linkState`) and bookkeeping (`updatedAt`, `lastModifiedBy`, `createdAt`).
 * This also means the Function's own `number` write produces no entries, so
 * the trigger does not loop.
 */
export function diffTask(before: DocData | null, after: DocData | null): AuditDraft[] {
  if (!before && !after) return [];
  if (!before && after) {
    return [
      draft('task_created', null, null, null, {
        title: after.title ?? null,
        columnId: after.columnId ?? null,
        statusCategory: after.statusCategory ?? null,
        assigneeIds: stringArray(after.assigneeIds),
        kind: after.kind ?? 'task',
      }),
    ];
  }
  if (before && !after) return [draft('task_deleted', null, null, null, { hard: true })];

  const b = before as DocData;
  const a = after as DocData;
  const out: AuditDraft[] = [];

  if (!isSet(b.deletedAt) && isSet(a.deletedAt))
    out.push(draft('task_deleted', 'deletedAt', null, a.deletedAt));
  if (isSet(b.deletedAt) && !isSet(a.deletedAt))
    out.push(draft('task_restored', 'deletedAt', b.deletedAt, null));

  if (!valuesEqual(b.columnId, a.columnId)) {
    const meta: Record<string, unknown> = {
      oldCategory: b.statusCategory ?? null,
      newCategory: a.statusCategory ?? null,
    };
    // "Completed while blocked": record which blockers were still open.
    if (
      a.statusCategory === 'done' &&
      b.statusCategory !== 'done' &&
      typeof a.openBlockerCount === 'number' &&
      a.openBlockerCount > 0
    ) {
      meta.openBlockerIds = stringArray(a.openBlockerIds ?? a.blockedByIds);
    }
    out.push(draft('status_moved', 'columnId', b.columnId, a.columnId, meta));
  }

  const beforeAssignees = stringArray(b.assigneeIds);
  const afterAssignees = stringArray(a.assigneeIds);
  for (const id of afterAssignees)
    if (!beforeAssignees.includes(id)) out.push(draft('assignee_added', 'assigneeIds', null, id));
  for (const id of beforeAssignees)
    if (!afterAssignees.includes(id)) out.push(draft('assignee_removed', 'assigneeIds', id, null));

  const beforeDone = doneByKeys(b);
  const afterDone = doneByKeys(a);
  const completionChanged =
    afterDone.some((id) => !beforeDone.includes(id)) ||
    beforeDone.some((id) => !afterDone.includes(id));
  if (completionChanged) {
    const meta = { taskComplete: taskComplete(a) };
    for (const id of afterDone)
      if (!beforeDone.includes(id))
        out.push(draft('completed_by', 'completion.doneBy', null, id, meta));
    for (const id of beforeDone)
      if (!afterDone.includes(id))
        out.push(draft('completion_undone', 'completion.doneBy', id, null, meta));
  }

  for (const field of AUDITED_TASK_FIELDS) {
    const oldValue = get(b, field);
    const newValue = get(a, field);
    if (!valuesEqual(oldValue, newValue))
      out.push(draft('field_changed', field, oldValue, newValue));
  }
  return out;
}

/** History entries (on the parent task) for a comment write. Reactions are not audited. */
export function diffComment(
  commentId: string,
  before: DocData | null,
  after: DocData | null,
): AuditDraft[] {
  const meta = { commentId };
  if (!before && !after) return [];
  if (!before && after)
    return [
      draft('comment_added', 'body', null, after.body, {
        ...meta,
        parentCommentId: after.parentCommentId ?? null,
      }),
    ];
  if (before && !after)
    return [draft('comment_deleted', 'body', before.body, null, { ...meta, hard: true })];
  const b = before as DocData;
  const a = after as DocData;
  if (!isSet(b.deletedAt) && isSet(a.deletedAt))
    return [draft('comment_deleted', 'body', b.body, null, meta)];
  if (!valuesEqual(b.body, a.body)) return [draft('comment_edited', 'body', b.body, a.body, meta)];
  return [];
}

export interface Actor {
  actorId: string | null;
  actorKind: AuditActorKind;
}

/**
 * Who made the change. Rules force `lastModifiedBy == auth pid` on every
 * client write, so it is trustworthy. A hard delete (Admin only) has no
 * after-state and is attributed to the system, keeping the last editor.
 */
export function resolveActor(
  before: DocData | null,
  after: DocData | null,
  fallbackField?: string,
): Actor {
  const source = after ?? before;
  const pick = (doc: DocData | null): string | null => {
    if (!doc) return null;
    if (typeof doc.lastModifiedBy === 'string' && doc.lastModifiedBy) return doc.lastModifiedBy;
    const fb = fallbackField ? doc[fallbackField] : undefined;
    return typeof fb === 'string' && fb ? fb : null;
  };
  const actorId = pick(source);
  if (!after) return { actorId, actorKind: 'system' };
  return { actorId, actorKind: actorId ? 'user' : 'system' };
}

/** Deterministic event ids make trigger retries idempotent (same ids are overwritten). */
export function auditEventIds(triggerEventId: string, count: number): string[] {
  const safe = triggerEventId.replace(/[^A-Za-z0-9_-]/g, '_');
  return Array.from({ length: count }, (_, i) => `${safe}_${String(i).padStart(3, '0')}`);
}

/** The responsibleIds the task should have, or null if it already has them. */
export function responsibleIdsUpdate(after: DocData | null): string[] | null {
  if (!after || after.kind === 'mirror') return null;
  const want = computeResponsibleIds(
    stringArray(after.assigneeIds),
    typeof after.creatorId === 'string' ? after.creatorId : null,
  );
  return valuesEqual(stringArray(after.responsibleIds), want) && Array.isArray(after.responsibleIds)
    ? null
    : want;
}

/** True if a task should get a short number from the project counter. */
export function needsNumber(after: DocData | null): boolean {
  if (!after) return false;
  if (after.kind === 'mirror') return false;
  if (isSet(after.deletedAt)) return false;
  return typeof after.number !== 'number';
}
