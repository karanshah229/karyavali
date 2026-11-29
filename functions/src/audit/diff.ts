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

/** Project data used to name Statuses and tags in History. */
export interface DiffContext {
  columns?: readonly { id: string; name: string; category: string }[];
  deletedColumns?: Record<string, { name: string; category: string }>;
  tags?: Record<string, { name: string }>;
  deletedTags?: Record<string, { name: string }>;
}

function columnInfo(
  ctx: DiffContext,
  columnId: unknown,
): { name: string | null; category: string | null; deleted: boolean } {
  if (typeof columnId !== 'string') return { name: null, category: null, deleted: false };
  const live = (ctx.columns ?? []).find((c) => c.id === columnId);
  if (live) return { name: live.name, category: live.category, deleted: false };
  const gone = ctx.deletedColumns?.[columnId];
  if (gone) return { name: gone.name, category: gone.category, deleted: true };
  return { name: null, category: null, deleted: false };
}

function tagName(ctx: DiffContext, tagId: string): string | null {
  return ctx.tags?.[tagId]?.name ?? ctx.deletedTags?.[tagId]?.name ?? null;
}

interface Item {
  id: string;
  text: string;
  done: boolean;
}

function checklistItems(value: unknown): Item[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is Record<string, unknown> => v !== null && typeof v === 'object')
    .filter((v) => typeof v.id === 'string')
    .map((v) => ({
      id: v.id as string,
      text: typeof v.text === 'string' ? v.text : '',
      done: v.done === true,
    }));
}

function checklistDrafts(before: unknown, after: unknown): AuditDraft[] {
  const b = checklistItems(before);
  const a = checklistItems(after);
  const out: AuditDraft[] = [];
  const meta = (i: Item) => ({ itemId: i.id, text: i.text });
  for (const item of a) {
    const old = b.find((x) => x.id === item.id);
    if (!old) {
      out.push(draft('checklist_item_added', 'checklist', null, item.text, meta(item)));
      if (item.done)
        out.push(draft('checklist_item_checked', 'checklist', null, item.text, meta(item)));
      continue;
    }
    if (old.text !== item.text)
      out.push(draft('checklist_item_edited', 'checklist', old.text, item.text, meta(item)));
    if (old.done !== item.done)
      out.push(
        draft(
          item.done ? 'checklist_item_checked' : 'checklist_item_unchecked',
          'checklist',
          null,
          item.text,
          meta(item),
        ),
      );
  }
  for (const item of b)
    if (!a.some((x) => x.id === item.id))
      out.push(draft('checklist_item_removed', 'checklist', item.text, null, meta(item)));
  return out;
}

/** Fields whose change is shown as one date event (value + hasTime flag). */
const DATE_FIELDS = [
  ['dueAt', 'dueHasTime'],
  ['startAt', 'startHasTime'],
] as const;

/**
 * History entries for a task write (event shapes: packages/shared/src/history.ts).
 *
 * Not audited on purpose: `order` (reordering inside a status), derived or
 * server-maintained fields (`statusCategory`, `number`, `responsibleIds`,
 * `ancestorIds`, `deletedWith`, `serverNote`, `openBlockerCount`,
 * `openBlockerIds`, `blockedByIds`, `timeLoggedMinutes`, `snapshot`,
 * `linkState`) and bookkeeping (`updatedAt`, `lastModifiedBy`, `createdAt`).
 * The Function's own derived-field writes therefore produce no entries, so
 * the trigger does not loop.
 */
export function diffTask(
  before: DocData | null,
  after: DocData | null,
  ctx: DiffContext = {},
): AuditDraft[] {
  if (!before && !after) return [];
  if (!before && after) {
    return [
      draft('task_created', null, null, null, {
        title: after.title ?? null,
        columnId: after.columnId ?? null,
        columnName: columnInfo(ctx, after.columnId).name,
        statusCategory: after.statusCategory ?? null,
        assigneeIds: stringArray(after.assigneeIds),
        kind: after.kind ?? 'task',
        parentId: typeof after.parentId === 'string' ? after.parentId : null,
      }),
    ];
  }
  if (before && !after) return [draft('task_deleted', null, null, null, { hard: true })];

  const b = before as DocData;
  const a = after as DocData;
  const out: AuditDraft[] = [];

  if (!isSet(b.deletedAt) && isSet(a.deletedAt)) {
    const meta = typeof a.deletedWith === 'string' ? { cascadeFrom: a.deletedWith } : null;
    out.push(draft('task_deleted', 'deletedAt', null, a.deletedAt, meta));
  }
  if (isSet(b.deletedAt) && !isSet(a.deletedAt)) {
    const meta = typeof b.deletedWith === 'string' ? { cascadeFrom: b.deletedWith } : null;
    out.push(draft('task_restored', 'deletedAt', b.deletedAt, null, meta));
  }

  if (b.archived !== true && a.archived === true)
    out.push(draft('task_archived', 'archived', false, true));
  if (b.archived === true && a.archived !== true)
    out.push(draft('task_unarchived', 'archived', true, false));

  if (!valuesEqual(b.columnId, a.columnId)) {
    const oldCol = columnInfo(ctx, b.columnId);
    const newCol = columnInfo(ctx, a.columnId);
    const meta: Record<string, unknown> = {
      oldName: oldCol.name,
      newName: newCol.name,
      oldCategory: oldCol.category ?? b.statusCategory ?? null,
      newCategory: newCol.category ?? a.statusCategory ?? null,
    };
    if (oldCol.deleted) meta.reason = 'status_deleted';
    // "Completed while blocked": record which blockers were still open.
    if (
      meta.newCategory === 'done' &&
      meta.oldCategory !== 'done' &&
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

  const beforeTags = stringArray(b.tagIds);
  const afterTags = stringArray(a.tagIds);
  for (const id of afterTags)
    if (!beforeTags.includes(id))
      out.push(draft('tag_added', 'tagIds', null, id, { tagId: id, name: tagName(ctx, id) }));
  for (const id of beforeTags)
    if (!afterTags.includes(id))
      out.push(draft('tag_removed', 'tagIds', id, null, { tagId: id, name: tagName(ctx, id) }));

  out.push(...checklistDrafts(b.checklist, a.checklist));

  // A parent change reverted by the Function (cycle) is not History.
  const parentReverted = !valuesEqual(b.serverNote, a.serverNote) && isSet(a.serverNote);
  for (const field of AUDITED_TASK_FIELDS) {
    if (field === 'parentId' && parentReverted) continue;
    const dateFlag = DATE_FIELDS.find(([f]) => f === field)?.[1];
    const oldValue = get(b, field);
    const newValue = get(a, field);
    if (dateFlag) {
      const oldHasTime = b[dateFlag] === true;
      const newHasTime = a[dateFlag] === true;
      if (!valuesEqual(oldValue, newValue) || (isSet(newValue) && oldHasTime !== newHasTime))
        out.push(draft('field_changed', field, oldValue, newValue, { oldHasTime, newHasTime }));
      continue;
    }
    if (!valuesEqual(oldValue, newValue))
      out.push(draft('field_changed', field, oldValue, newValue));
  }
  return out;
}

/** A History entry for another task (the parent of the written task). */
export interface ParentAuditDraft {
  parentId: string;
  draft: AuditDraft;
}

/**
 * "Subtask added / removed" entries on parent tasks (ux-spec §16.3): on
 * create under a parent, on reparenting (removed from the old parent, added
 * to the new one), and on delete / restore of the subtask itself. Cascade
 * deletes and restores (the parent is going too) are not repeated on the
 * parent. A parent change reverted for a cycle is skipped.
 */
export function subtaskDrafts(
  taskId: string,
  before: DocData | null,
  after: DocData | null,
): ParentAuditDraft[] {
  const parentOf = (d: DocData | null): string | null =>
    d && typeof d.parentId === 'string' && d.parentId ? d.parentId : null;
  const doc = after ?? before;
  const title = doc && typeof doc.title === 'string' ? doc.title : null;
  const make = (
    parentId: string,
    type: 'subtask_added' | 'subtask_removed',
    reason: string,
  ): ParentAuditDraft => ({
    parentId,
    draft: draft(
      type,
      null,
      type === 'subtask_removed' ? taskId : null,
      type === 'subtask_added' ? taskId : null,
      { taskId, title, reason },
    ),
  });
  if (!after) return [];
  const newParent = parentOf(after);
  if (!before) {
    return newParent && !isSet(after.deletedAt) && newParent !== taskId
      ? [make(newParent, 'subtask_added', 'created')]
      : [];
  }
  const out: ParentAuditDraft[] = [];
  const oldParent = parentOf(before);
  const wasDeleted = isSet(before.deletedAt);
  const isDeleted = isSet(after.deletedAt);
  const parentReverted =
    !valuesEqual(before.serverNote, after.serverNote) && isSet(after.serverNote);
  if (oldParent !== newParent && !parentReverted && !wasDeleted && !isDeleted) {
    if (oldParent) out.push(make(oldParent, 'subtask_removed', 'reparented'));
    if (newParent && newParent !== taskId) out.push(make(newParent, 'subtask_added', 'reparented'));
  }
  if (newParent && !wasDeleted && isDeleted && !isSet(after.deletedWith))
    out.push(make(newParent, 'subtask_removed', 'deleted'));
  if (newParent && wasDeleted && !isDeleted && !isSet(before.deletedWith))
    out.push(make(newParent, 'subtask_added', 'restored'));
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
