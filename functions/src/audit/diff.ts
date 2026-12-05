/**
 * Pure audit diff: turn a before/after pair of documents into History
 * entries. No Firebase imports, so it is unit-tested directly.
 */
import { createHash } from 'node:crypto';
import {
  AUDIT_TEXT_LIMIT,
  AUDITED_TASK_FIELDS,
  completionProgress,
  computeResponsibleIds,
  inverseRelation,
  isRelationType,
  isTaskComplete,
  parseMentions,
  type AuditActorKind,
  type AuditEventType,
  type Completion,
  type ProjectAuditEventType,
  type RelationType,
} from '@karyavali/shared';
import { toStorable, valuesEqual } from '../lib/equality';

/** An audit event before `at` and the actor are stamped on it. */
export interface AuditDraft<T extends string = AuditEventType> {
  type: T;
  field: string | null;
  old: unknown;
  new: unknown;
  meta: Record<string, unknown> | null;
}

export type DocData = Record<string, unknown>;

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * Long text values are cut to AUDIT_TEXT_LIMIT characters (costs.md risk 3):
 * meta.truncated lists which sides, meta.oldHash / newHash hash the full text.
 */
export function truncateDraft<T extends string>(d: AuditDraft<T>): AuditDraft<T> {
  const cut: ('old' | 'new')[] = [];
  const extra: Record<string, unknown> = {};
  const shorten = (side: 'old' | 'new', v: unknown): unknown => {
    if (typeof v !== 'string' || v.length <= AUDIT_TEXT_LIMIT) return v;
    cut.push(side);
    extra[`${side}Hash`] = sha256(v);
    return v.slice(0, AUDIT_TEXT_LIMIT);
  };
  const oldValue = shorten('old', d.old);
  const newValue = shorten('new', d.new);
  if (cut.length === 0) return d;
  return {
    ...d,
    old: oldValue,
    new: newValue,
    meta: { ...(d.meta ?? {}), truncated: cut, ...extra },
  };
}

function draft<T extends string = AuditEventType>(
  type: T,
  field: string | null,
  oldValue: unknown,
  newValue: unknown,
  meta: Record<string, unknown> | null = null,
): AuditDraft<T> {
  return truncateDraft({
    type,
    field,
    old: toStorable(oldValue),
    new: toStorable(newValue),
    meta: meta ? (toStorable(meta) as Record<string, unknown>) : null,
  });
}

function noteCode(doc: DocData | null): string | null {
  const note = doc?.serverNote as { code?: unknown } | null | undefined;
  return note && typeof note.code === 'string' ? note.code : null;
}

/** The Function just set serverNote with this code in this write. */
function noteSet(b: DocData, a: DocData, code: string): boolean {
  return noteCode(a) === code && !valuesEqual(b.serverNote, a.serverNote);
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
  /** Who made the write (lastModifiedBy), for "unassigned themselves". */
  actorId?: string | null;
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
    if (noteSet(b, a, 'completed_by_all')) meta.reason = 'completed_by_all';
    // "Completed this for everyone": moved into Done before every part was marked.
    if (meta.newCategory === 'done' && meta.oldCategory !== 'done') {
      const completion = a.completion as Partial<Completion<unknown>> | undefined;
      const assignees = stringArray(a.assigneeIds);
      if (completion?.mode === 'all' && assignees.length > 0 && !taskComplete(a)) {
        const p = completionProgress({ doneBy: completion.doneBy ?? {} }, assignees);
        meta.forced = true;
        meta.doneCount = p.done;
        meta.total = p.total;
      }
    }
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
  // M2b number change (reassignPerson): one "moved this to the new number" entry
  // instead of assignee and part-done changes.
  const reassigned = noteSet(b, a, 'number_changed');
  if (reassigned) {
    const note = a.serverNote as { fromPersonId?: unknown; toPersonId?: unknown };
    const from = typeof note.fromPersonId === 'string' ? note.fromPersonId : null;
    const to = typeof note.toPersonId === 'string' ? note.toPersonId : null;
    out.push(
      draft('person_reassigned', 'assigneeIds', from, to, { fromPersonId: from, toPersonId: to }),
    );
  }
  for (const id of reassigned ? [] : afterAssignees)
    if (!beforeAssignees.includes(id)) out.push(draft('assignee_added', 'assigneeIds', null, id));
  const removedByServer = noteSet(b, a, 'member_removed');
  for (const id of reassigned ? [] : beforeAssignees)
    if (!afterAssignees.includes(id)) {
      const meta: Record<string, unknown> = {};
      if (removedByServer) meta.reason = 'member_removed';
      else if (ctx.actorId && ctx.actorId === id) meta.self = true;
      out.push(
        draft('assignee_removed', 'assigneeIds', id, null, Object.keys(meta).length ? meta : null),
      );
    }

  const beforeDone = doneByKeys(b);
  const afterDone = doneByKeys(a);
  const completionChanged =
    afterDone.some((id) => !beforeDone.includes(id)) ||
    beforeDone.some((id) => !afterDone.includes(id));
  if (completionChanged && !reassigned) {
    const completion = a.completion as Partial<Completion<unknown>> | undefined;
    const progress = completionProgress({ doneBy: completion?.doneBy ?? {} }, afterAssignees);
    const meta = {
      taskComplete: taskComplete(a),
      mode: completion?.mode === 'all' ? 'all' : 'any',
      done: progress.done,
      total: progress.total,
    };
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
  const parentReverted = noteSet(b, a, 'parent_cycle');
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
  const parentReverted = noteSet(before, after, 'parent_cycle');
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
function mentionsOf(doc: DocData): string[] {
  return typeof doc.body === 'string' ? parseMentions(doc.body) : stringArray(doc.mentionIds);
}

/**
 * History entries (on the parent task) for a comment write. Reactions are not
 * audited. A deleted comment's text is NOT put in History (members can read
 * History); onCommentWrite keeps it for the author only (A27 revised).
 * `parentAuthorId`: author of the comment replied to, for "replied to {name}".
 */
export function diffComment(
  commentId: string,
  before: DocData | null,
  after: DocData | null,
  parentAuthorId: string | null = null,
): AuditDraft[] {
  const meta = { commentId };
  if (!before && !after) return [];
  if (!before && after)
    return [
      draft('comment_added', 'body', null, after.body, {
        ...meta,
        parentCommentId: typeof after.parentCommentId === 'string' ? after.parentCommentId : null,
        parentAuthorId,
        mentionIds: mentionsOf(after),
      }),
    ];
  if (before && !after)
    return [draft('comment_deleted', 'body', null, null, { ...meta, hard: true })];
  const b = before as DocData;
  const a = after as DocData;
  if (!isSet(b.deletedAt) && isSet(a.deletedAt))
    return [draft('comment_deleted', 'body', null, null, meta)];
  if (isSet(a.deletedAt)) return [];
  if (!valuesEqual(b.body, a.body)) {
    const was = mentionsOf(b);
    const now = mentionsOf(a);
    return [
      draft('comment_edited', 'body', b.body, a.body, {
        ...meta,
        mentionIds: now,
        addedMentionIds: now.filter((id) => !was.includes(id)),
      }),
    ];
  }
  return [];
}

/** The other task of a relation, as History names it. */
export interface RelationOther {
  title: string | null;
  shortId: string | null;
}

function relationState(doc: DocData | null): RelationType | null {
  if (!doc || isSet(doc.deletedAt) || !isRelationType(doc.type)) return null;
  return doc.type;
}

/**
 * History for a relation doc write, seen from the task that holds it:
 * link_added / link_removed (a type change is removed + added). `inverse`
 * gives the drafts for the other task instead (types inverted, naming this
 * task as `other`).
 */
export function diffRelation(
  before: DocData | null,
  after: DocData | null,
  other: { projectId: string; taskId: string } & RelationOther,
  inverse = false,
): AuditDraft[] {
  const was = relationState(before);
  const now = relationState(after);
  if (was === now) return [];
  const view = (t: RelationType): RelationType => (inverse ? inverseRelation(t) : t);
  const meta = (t: RelationType) => ({
    relationType: view(t),
    otherProjectId: other.projectId,
    otherTaskId: other.taskId,
    otherTitle: other.title,
    otherShortId: other.shortId,
  });
  const out: AuditDraft[] = [];
  if (was) out.push(draft('link_removed', 'links', other.taskId, null, meta(was)));
  if (now) out.push(draft('link_added', 'links', null, other.taskId, meta(now)));
  return out;
}

/**
 * Project History for a member doc write (ux-spec E26). Role changes to or
 * from owner are written by the transferOwnership callable itself, and
 * deletes by the leave/remove callables (they know who did it).
 */
export function diffMember(
  personId: string,
  before: DocData | null,
  after: DocData | null,
): { drafts: AuditDraft<ProjectAuditEventType>[]; actor: Actor } {
  const none = { drafts: [], actor: { actorId: null, actorKind: 'system' as AuditActorKind } };
  if (!after) return none;
  if (!before) {
    if (after.via === 'creator') return none;
    const actorId = typeof after.addedBy === 'string' ? after.addedBy : null;
    return {
      drafts: [
        draft<ProjectAuditEventType>('member_added', 'members', null, personId, {
          personId,
          role: after.role ?? null,
          via: after.via ?? null,
          state: after.state ?? null,
        }),
      ],
      actor: { actorId, actorKind: actorId ? 'user' : 'system' },
    };
  }
  const drafts: AuditDraft<ProjectAuditEventType>[] = [];
  let actor: Actor = none.actor;
  if (before.role !== after.role && before.role !== 'owner' && after.role !== 'owner') {
    drafts.push(
      draft<ProjectAuditEventType>('member_role_changed', 'role', before.role, after.role, {
        personId,
      }),
    );
    const by = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
    actor = { actorId: by, actorKind: by ? 'user' : 'system' };
  }
  if (before.state === 'pending' && after.state === 'active') {
    drafts.push(
      draft<ProjectAuditEventType>('member_joined', 'state', 'pending', 'active', { personId }),
    );
    if (drafts.length === 1) actor = { actorId: personId, actorKind: 'system' };
  }
  return { drafts, actor };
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
