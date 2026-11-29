import type { AuditActorKind, ChecklistItem, Column, Tag } from '@karyavali/shared';

import { formatDayMonth, formatTime } from '@/features/tasks/domain/dates';

import { historyStrings as H } from '../strings';

/** An audit event (projects/{p}/tasks/{t}/audit/{id}) with its id and server time in ms. */
export type HistoryEvent = {
  id: string;
  /** Server time; null while the server has not stamped it (should not happen for audit docs). */
  atMs: number | null;
  actorId: string | null;
  actorKind: AuditActorKind;
  /** AuditEventType, kept as string so newer event types never break older clients. */
  type: string;
  field: string | null;
  old: unknown;
  new: unknown;
  meta: Record<string, unknown> | null;
};

/** A piece of a sentence; bold pieces carry meaning by weight, never by colour (ux-spec §17). */
export type SentencePart = { text: string; bold?: boolean };

export type HistorySentence = {
  /** Unique per sentence (one event can yield several, e.g. two tags added at once). */
  key: string;
  eventId: string;
  actorId: string | null;
  atMs: number | null;
  parts: SentencePart[];
  /** Plain text, for screen readers and copying. */
  text: string;
  /** Before/after text for "edited the notes" (shown on tap). */
  detail?: { before: string; after: string };
};

export type SentenceContext = {
  viewerId: string | null;
  /** Display name for a person (L2 rule: contact name, else profile name, else masked number). */
  nameOf(personId: string): string | null;
  columns: readonly Column[];
  tags: Readonly<Record<string, Tag>>;
  nowMs: number;
};

/** "You" for the viewer, otherwise the display name (ux-spec §16.3). */
export function actorName(
  actorId: string | null,
  actorKind: AuditActorKind,
  ctx: Pick<SentenceContext, 'viewerId' | 'nameOf'>,
): string {
  if (actorKind === 'automation') return H.automation;
  if (actorId && actorId === ctx.viewerId) return H.you;
  if (actorId) return ctx.nameOf(actorId) ?? H.someone;
  return actorKind === 'system' ? H.system : H.someone;
}

/** Timestamps arrive as Firestore Timestamps, {seconds, nanoseconds} maps or epoch numbers. */
export function toMillis(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object') {
    const v = value as { toMillis?: () => number; seconds?: unknown; _seconds?: unknown };
    if (typeof v.toMillis === 'function') {
      try {
        return v.toMillis();
      } catch {
        return null;
      }
    }
    const seconds = typeof v.seconds === 'number' ? v.seconds : v._seconds;
    if (typeof seconds === 'number') return seconds * 1000;
  }
  return null;
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
const asStrings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function asChecklist(v: unknown): ChecklistItem[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (x): x is ChecklistItem =>
      !!x && typeof x === 'object' && typeof (x as ChecklistItem).id === 'string',
  );
}

/**
 * Fills `{key}` placeholders into parts. Keys listed in `bold` become bold parts.
 */
export function fill(
  template: string,
  vars: Record<string, string>,
  bold: readonly string[] = [],
): SentencePart[] {
  const parts: SentencePart[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    if (m.index > last) parts.push({ text: template.slice(last, m.index) });
    const key = m[1] as string;
    const value = key in vars ? (vars[key] as string) : m[0];
    parts.push(bold.includes(key) ? { text: value, bold: true } : { text: value });
    last = m.index + m[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}

function statusName(columnId: unknown, columns: readonly Column[]): string {
  const col = columns.find((c) => c.id === columnId);
  return col?.name ?? H.deletedStatus;
}

function tagName(tagId: string, tags: Readonly<Record<string, Tag>>): string {
  return tags[tagId]?.name ?? H.deletedTag;
}

function priorityName(value: unknown): string {
  return typeof value === 'string' && value in H.priorities
    ? H.priorities[value as keyof typeof H.priorities]
    : H.noneValue;
}

function dateText(value: unknown, nowMs: number, hasTime: boolean): string | null {
  const ms = toMillis(value);
  if (ms == null) return null;
  return hasTime ? `${formatDayMonth(ms, nowMs)} ${formatTime(ms)}` : formatDayMonth(ms, nowMs);
}

const metaBool = (e: HistoryEvent, key: string) => e.meta?.[key] === true;
const metaString = (e: HistoryEvent, key: string): string | null => {
  const value = e.meta?.[key];
  return typeof value === 'string' ? value : null;
};

type Body = { parts: SentencePart[]; detail?: HistorySentence['detail'] };

function dateBodies(e: HistoryEvent, ctx: SentenceContext, kind: 'due' | 'start'): Body[] {
  // meta.oldHasTime / newHasTime travel with the event (shared history.ts, date_changed).
  const oldText = dateText(e.old, ctx.nowMs, metaBool(e, 'oldHasTime'));
  const newText = dateText(e.new, ctx.nowMs, metaBool(e, 'newHasTime'));
  const t =
    kind === 'due'
      ? {
          set: H.sentences.dueSet,
          changed: H.sentences.dueChanged,
          removed: H.sentences.dueRemoved,
        }
      : {
          set: H.sentences.startSet,
          changed: H.sentences.startChanged,
          removed: H.sentences.startRemoved,
        };
  if (newText && !oldText) return [{ parts: fill(t.set, { new: newText }) }];
  if (newText && oldText) {
    // Same day, only the stored time changed: not worth a line.
    if (newText === oldText) return [];
    return [{ parts: fill(t.changed, { old: oldText, new: newText }) }];
  }
  if (!newText && oldText) return [{ parts: fill(t.removed, {}) }];
  return [];
}

function checklistBodies(e: HistoryEvent): Body[] {
  const before = asChecklist(e.old);
  const after = asChecklist(e.new);
  const byId = new Map(before.map((i) => [i.id, i]));
  const afterIds = new Set(after.map((i) => i.id));
  const out: Body[] = [];
  for (const item of after) {
    const prev = byId.get(item.id);
    if (!prev) {
      out.push({ parts: fill(H.sentences.checklistAdded, { text: item.text }) });
      continue;
    }
    if (prev.text !== item.text)
      out.push({ parts: fill(H.sentences.checklistRenamed, { old: prev.text, new: item.text }) });
    if (prev.done !== item.done)
      out.push({
        parts: fill(item.done ? H.sentences.checklistChecked : H.sentences.checklistUnchecked, {
          text: item.text,
        }),
      });
  }
  for (const item of before)
    if (!afterIds.has(item.id))
      out.push({ parts: fill(H.sentences.checklistRemoved, { text: item.text }) });
  return out;
}

function fieldBodies(e: HistoryEvent, ctx: SentenceContext): Body[] {
  switch (e.field) {
    case 'title':
      return [{ parts: fill(H.sentences.renamed, { old: asString(e.old) }) }];
    case 'description':
      return [
        {
          parts: fill(H.sentences.notes, {}),
          detail: { before: asString(e.old), after: asString(e.new) },
        },
      ];
    case 'priority':
      return [
        {
          parts: fill(H.sentences.priority, { old: priorityName(e.old), new: priorityName(e.new) }),
        },
      ];
    case 'tagIds': {
      const before = asStrings(e.old);
      const after = asStrings(e.new);
      return [
        ...after
          .filter((id) => !before.includes(id))
          .map((id) => ({ parts: fill(H.sentences.tagAdded, { tag: tagName(id, ctx.tags) }) })),
        ...before
          .filter((id) => !after.includes(id))
          .map((id) => ({ parts: fill(H.sentences.tagRemoved, { tag: tagName(id, ctx.tags) }) })),
      ];
    }
    case 'dueAt':
      return dateBodies(e, ctx, 'due');
    case 'startAt':
      return dateBodies(e, ctx, 'start');
    case 'checklist':
      return checklistBodies(e);
    case 'archived':
      return [{ parts: fill(e.new === true ? H.sentences.archived : H.sentences.unarchived, {}) }];
    default:
      // dueHasTime/startHasTime travel with dueAt/startAt; parentId, fields, recurrence and the
      // rest have no M1 sentence.
      return [];
  }
}

/** Checklist item text: meta.text (shared history.ts), else the new/old value. */
function itemText(e: HistoryEvent): string {
  return metaString(e, 'text') ?? (asString(e.new) || asString(e.old));
}

function subtaskTitle(e: HistoryEvent): string {
  const fromMeta = metaString(e, 'title');
  if (fromMeta) return fromMeta;
  // Backend events carry the child id in old/new, not a title.
  if (e.meta && 'taskId' in e.meta) return H.untitledSubtask;
  const value = e.type === 'subtask_removed' ? e.old : e.new;
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { title?: unknown }).title === 'string'
  )
    return (value as { title: string }).title;
  return '';
}

function bodies(e: HistoryEvent, ctx: SentenceContext): Body[] {
  switch (e.type) {
    case 'task_created':
      return [{ parts: fill(H.sentences.created, {}) }];
    case 'status_moved': {
      // Names are resolved at write time (meta), so a later rename does not rewrite History.
      const newName = metaString(e, 'newName') ?? statusName(e.new, ctx.columns);
      if (e.old == null) return [{ parts: fill(H.sentences.movedTo, { new: newName }, ['new']) }];
      const oldName = metaString(e, 'oldName') ?? statusName(e.old, ctx.columns);
      return [{ parts: fill(H.sentences.moved, { old: oldName, new: newName }, ['old', 'new']) }];
    }
    case 'tag_added':
    case 'tag_removed': {
      const id = metaString(e, 'tagId') ?? asString(e.type === 'tag_added' ? e.new : e.old);
      const tag = metaString(e, 'name') ?? tagName(id, ctx.tags);
      const template = e.type === 'tag_added' ? H.sentences.tagAdded : H.sentences.tagRemoved;
      return [{ parts: fill(template, { tag }) }];
    }
    case 'checklist_item_added':
      return [{ parts: fill(H.sentences.checklistAdded, { text: itemText(e) }) }];
    case 'checklist_item_checked':
      return [{ parts: fill(H.sentences.checklistChecked, { text: itemText(e) }) }];
    case 'checklist_item_unchecked':
      return [{ parts: fill(H.sentences.checklistUnchecked, { text: itemText(e) }) }];
    case 'checklist_item_removed':
      return [{ parts: fill(H.sentences.checklistRemoved, { text: itemText(e) }) }];
    case 'checklist_item_edited':
      return [
        {
          parts: fill(H.sentences.checklistRenamed, {
            old: asString(e.old),
            new: asString(e.new) || itemText(e),
          }),
        },
      ];
    case 'task_archived':
      return [{ parts: fill(H.sentences.archived, {}) }];
    case 'task_unarchived':
      return [{ parts: fill(H.sentences.unarchived, {}) }];
    case 'field_changed':
      return fieldBodies(e, ctx);
    case 'task_deleted':
      return [{ parts: fill(H.sentences.deleted, {}) }];
    case 'task_restored':
      return [{ parts: fill(H.sentences.restored, {}) }];
    case 'subtask_added': {
      const restored = e.meta?.reason === 'restored';
      const template = restored ? H.sentences.subtaskRestored : H.sentences.subtaskAdded;
      return [{ parts: fill(template, { title: subtaskTitle(e) }) }];
    }
    case 'subtask_removed': {
      const deleted = e.meta?.reason === 'deleted';
      const template = deleted ? H.sentences.subtaskDeleted : H.sentences.subtaskRemoved;
      return [{ parts: fill(template, { title: subtaskTitle(e) }) }];
    }
    case 'assignee_added':
    case 'assignee_removed': {
      const id = asString(e.type === 'assignee_added' ? e.new : e.old);
      const name = id === ctx.viewerId ? H.you : (ctx.nameOf(id) ?? H.someone);
      return [
        {
          parts: fill(e.type === 'assignee_added' ? H.sentences.assigned : H.sentences.unassigned, {
            name,
          }),
        },
      ];
    }
    case 'comment_added':
      return [{ parts: fill(H.sentences.commented, {}) }];
    case 'comment_edited':
      return [
        {
          parts: fill(H.sentences.commentEdited, {}),
          detail: { before: asString(e.old), after: asString(e.new) },
        },
      ];
    case 'comment_deleted':
      return [{ parts: fill(H.sentences.commentDeleted, {}) }];
    case 'shared_whatsapp':
      return [{ parts: fill(H.sentences.shared, {}) }];
    default:
      // completed_by / completion_undone duplicate status_moved in M1 (single person); M2
      // renders them with multi-assignee completion. Unknown types are skipped.
      return [];
  }
}

/**
 * Turns one audit event into zero or more History sentences (ux-spec §16.3), with the actor in
 * bold. Pure: all lookups come from `ctx`.
 */
export function eventSentences(e: HistoryEvent, ctx: SentenceContext): HistorySentence[] {
  const actor = actorName(e.actorId, e.actorKind, ctx);
  return bodies(e, ctx).map((body, i) => {
    const parts: SentencePart[] = [{ text: actor, bold: true }, { text: ' ' }, ...body.parts];
    return {
      key: `${e.id}:${i}`,
      eventId: e.id,
      actorId: e.actorId,
      atMs: e.atMs,
      parts,
      text: parts.map((p) => p.text).join(''),
      ...(body.detail ? { detail: body.detail } : {}),
    };
  });
}

/** All sentences for a list of events, keeping the input order. */
export function historySentences(
  events: readonly HistoryEvent[],
  ctx: SentenceContext,
): HistorySentence[] {
  return events.flatMap((e) => eventSentences(e, ctx));
}

/** Filter kinds of T8. */
export type HistoryFilter = 'all' | 'status' | 'fields';

export function matchesFilter(e: HistoryEvent, filter: HistoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'status') return e.type === 'status_moved';
  return (
    e.type === 'field_changed' || e.type.startsWith('tag_') || e.type.startsWith('checklist_item_')
  );
}
