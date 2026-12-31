import {
  commentPreviewText,
  floatingDateKey,
  recurrenceSummary,
  type M3HistorySentenceKey,
  type M4HistorySentenceKey,
  type AuditActorKind,
  type ChecklistItem,
  type Column,
  type Tag,
  NO_APPROVER,
} from '@karyavali/shared';

import { localNoonOfDay } from '@/data/dates';
import { formatFieldDate, formatFieldNumber } from '@/features/fields/domain/field-format';
import { formatDayMonth, formatTime } from '@/features/tasks/domain/dates';
import { formatDuration } from '@/features/tasks/domain/time-spent';
import { getLocale } from '@/i18n';

import { historyStrings as H } from '../strings';
import { viewerVerbParts } from './viewer-verbs';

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
  /** Tap target (M2): a comment ("Switches to Comments") or the other task of a relation. */
  action?: SentenceAction;
  /** M4 (12B.10): made by a rule: its id (the entry opens J21 for the Owner) and the muted cause line. */
  automation?: { ruleId: string | null; ruleName: string; cause: string | null };
};

export type SentenceAction =
  { kind: 'comment'; commentId: string } | { kind: 'task'; projectId: string; taskId: string };

export type SentenceContext = {
  viewerId: string | null;
  /** Display name for a person (L2 rule: contact name, else profile name, else masked number). */
  nameOf(personId: string): string | null;
  columns: readonly Column[];
  tags: Readonly<Record<string, Tag>>;
  nowMs: number;
  /** Short ID of a task by id ("HOME-9"), for "while it was blocked by {ID}" (M2). */
  taskLabel?(taskId: string): string | null;
  /** M4: a custom field's current name (automation cause lines). */
  fieldName?(fieldId: string): string | null;
};

/** "You" for the viewer, otherwise the display name (ux-spec §16.3). */
export function actorName(
  actorId: string | null,
  actorKind: AuditActorKind,
  ctx: Pick<SentenceContext, 'viewerId' | 'nameOf'>,
): string {
  if (actorKind === 'automation') return H.automation;
  // (eventSentences names the rule: Automation "{rule}".)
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
  const raw = toMillis(value);
  if (raw == null) return null;
  // Date-only values are floating calendar days (E60): read the stored day, not the instant.
  const ms = hasTime ? raw : (localNoonOfDay(floatingDateKey(raw)) ?? raw);
  return hasTime ? `${formatDayMonth(ms, nowMs)} ${formatTime(ms)}` : formatDayMonth(ms, nowMs);
}

const metaBool = (e: HistoryEvent, key: string) => e.meta?.[key] === true;
const metaString = (e: HistoryEvent, key: string): string | null => {
  const value = e.meta?.[key];
  return typeof value === 'string' ? value : null;
};

const lowerFirst = (s: string) => (s ? (s[0]?.toLowerCase() ?? '') + s.slice(1) : s);

/**
 * The repeat in a recurrence_set / _changed entry, in the reader's language: rebuilt from the
 * stored schedule (`new`); the server's English `summary` when the schedule can't be read.
 */
function repeatRule(e: HistoryEvent): string {
  const r = e.new as Parameters<typeof recurrenceSummary>[0] | null;
  if (r && typeof r === 'object' && typeof r.freq === 'string' && typeof r.interval === 'number') {
    try {
      return lowerFirst(
        recurrenceSummary(
          { ...r, byWeekday: r.byWeekday ?? [], anchor: r.anchor ?? {} },
          getLocale(),
        ),
      );
    } catch {
      // fall through to the stored English summary
    }
  }
  return metaString(e, 'summary') ?? '';
}

type Body = {
  parts: SentencePart[];
  detail?: HistorySentence['detail'];
  action?: SentenceAction;
  /** Replaces the actor ("{name} joined Karyavali", "{name} unassigned themselves"). */
  actor?: string;
  /** M3 system sentences without an actor ("This is updating again"). */
  noActor?: boolean;
};

/**
 * M3 sentences (shared M3_HISTORY_SENTENCES, translated in `H.m3`) have a leading "{actor} " that
 * eventSentences adds itself; `actorless` keeps the template as is.
 */
function m3(
  key: M3HistorySentenceKey,
  vars: Record<string, string>,
  bold: readonly string[] = [],
): SentencePart[] {
  const template = H.m3[key].replace(/^\{actor\} /, '');
  return fill(template, vars, bold);
}

const shortDate = (day: string | null, ms: number | null, nowMs: number): string => {
  const at = (day ? localNoonOfDay(day) : null) ?? ms;
  return at == null ? '' : formatDayMonth(at, nowMs);
};

/** Linked tasks, Move to project, Make a copy, Time spent and Repeat (ux-spec 16.3 M3). */
function m3Bodies(e: HistoryEvent, ctx: SentenceContext): Body[] | null {
  switch (e.type) {
    case 'mirror_added': {
      if (e.meta?.side === 'linked') {
        const p = metaString(e, 'sourceProjectId');
        const t = metaString(e, 'sourceTaskId');
        return [
          {
            parts: m3(
              'mirror_added_linked',
              { project: metaString(e, 'sourceProjectName') ?? H.someone },
              ['project'],
            ),
            ...(p && t ? { action: { kind: 'task' as const, projectId: p, taskId: t } } : {}),
          },
        ];
      }
      return [{ parts: m3('mirror_added_original', {}) }];
    }
    case 'mirror_removed':
      return e.actorId
        ? [{ parts: m3('mirror_removed_original', {}) }]
        : [{ parts: m3('mirror_removed_hidden', {}), noActor: true }];
    case 'mirror_synced':
      return [
        {
          parts: m3(
            'mirror_synced',
            {
              status: metaString(e, 'statusLabel') ?? '',
              new: metaString(e, 'toName') ?? statusName(metaString(e, 'toColumnId'), ctx.columns),
            },
            ['status', 'new'],
          ),
          noActor: true,
        },
      ];
    case 'mirror_frozen': {
      if (e.meta?.reason === 'no_access') {
        const id = metaString(e, 'personId');
        return [
          {
            parts: m3('mirror_frozen_no_access', { name: id ? personName(id, ctx) : H.someone }, [
              'name',
            ]),
            noActor: true,
          },
        ];
      }
      return [{ parts: m3('mirror_frozen_deleted', {}), noActor: true }];
    }
    case 'mirror_resumed':
      return [{ parts: m3('mirror_resumed', {}), noActor: true }];
    case 'mirror_followed_repeat':
      return [
        {
          parts: m3('mirror_followed_repeat', { id: metaString(e, 'shortId') ?? '' }),
          noActor: true,
        },
      ];
    case 'moved_project': {
      const dropped = asStrings(e.meta?.droppedTagNames);
      const vars = {
        'old project': metaString(e, 'fromProjectName') ?? '',
        'old id': metaString(e, 'fromShortId') ?? '',
        'new project': metaString(e, 'toProjectName') ?? '',
        tags: dropped.join(', '),
      };
      // Placeholders with spaces aren't matched by `fill`: substitute them first.
      const template = H.m3[dropped.length ? 'moved_project_tags' : 'moved_project']
        .replace(/^\{actor\} /, '')
        .replace('{old project}', vars['old project'])
        .replace('{old id}', vars['old id'])
        .replace('{new project}', vars['new project']);
      return [{ parts: fill(template, { tags: vars.tags }) }];
    }
    case 'copied_from':
    case 'copy_made': {
      const p = metaString(e, 'otherProjectId');
      const t = metaString(e, 'otherTaskId');
      const shortId = metaString(e, 'otherShortId');
      const title = metaString(e, 'otherTitle');
      const visible = !!(shortId || title);
      const key =
        e.type === 'copied_from'
          ? visible
            ? 'copied_from'
            : 'copied_from_hidden'
          : visible
            ? 'copy_made'
            : 'copy_made_hidden';
      return [
        {
          parts: m3(key, { task: [shortId, title].filter(Boolean).join(' ') }),
          ...(visible && p && t
            ? { action: { kind: 'task' as const, projectId: p, taskId: t } }
            : {}),
        },
      ];
    }
    case 'time_logged': {
      const minutes = metaNumber(e, 'minutes') ?? 0;
      const day = metaString(e, 'workDate');
      const atDay = e.atMs != null ? floatingDay(e.atMs) : null;
      const duration = formatDuration(minutes);
      if (day && atDay && day !== atDay)
        return [
          {
            parts: m3('time_logged_date', {
              duration,
              date: shortDate(day, null, ctx.nowMs),
            }),
          },
        ];
      return [{ parts: m3('time_logged', { duration }) }];
    }
    case 'time_edited':
      return [
        {
          parts: m3('time_edited', {
            old: formatDuration(metaNumber(e, 'oldMinutes') ?? 0),
            new: formatDuration(metaNumber(e, 'newMinutes') ?? 0),
          }),
        },
      ];
    case 'time_deleted':
      return [
        { parts: m3('time_deleted', { duration: formatDuration(metaNumber(e, 'minutes') ?? 0) }) },
      ];
    case 'recurrence_set':
    case 'recurrence_changed':
      return [{ parts: m3(e.type, { rule: repeatRule(e) }) }];
    case 'recurrence_stopped':
      return [{ parts: m3('recurrence_stopped', {}) }];
    case 'recurrence_spawned': {
      if (e.meta?.last === true)
        return [{ parts: m3('recurrence_spawned_last', {}), noActor: true }];
      const id = ctx.taskLabel?.(metaString(e, 'nextTaskId') ?? '') ?? '';
      const date = shortDate(metaString(e, 'dueDate'), metaNumber(e, 'dueAtMs'), ctx.nowMs);
      // KD-86: a repeating task has no due date.
      const parts = date
        ? m3('recurrence_spawned', { id, date })
        : m3('recurrence_spawned_no_due', { id });
      return [{ parts, noActor: true }];
    }
    case 'created_from_recurrence':
      return [
        {
          parts: m3('created_from_recurrence', { id: metaString(e, 'previousShortId') ?? '' }),
          noActor: true,
        },
      ];
    case 'link_removed': {
      const type = metaString(e, 'relationType');
      if (type !== 'clones' && type !== 'cloned_by') return null;
      const id = metaString(e, 'otherShortId') ?? metaString(e, 'otherTitle') ?? '';
      return [
        {
          parts: m3(type === 'clones' ? 'link_removed_clones' : 'link_removed_cloned_by', { id }),
        },
      ];
    }
    default:
      return null;
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0');
function floatingDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const metaNumber = (e: HistoryEvent, key: string): number | null => {
  const value = e.meta?.[key];
  return typeof value === 'number' ? value : null;
};

function personName(id: string, ctx: SentenceContext): string {
  return id === ctx.viewerId ? H.you : (ctx.nameOf(id) ?? H.someone);
}

/** Comment bodies in History: mention tokens read as "@Name". */
/** Before / after text of a comment: markdown syntax stripped (KD-29), mentions as "@Name". */
function commentText(body: string, ctx: SentenceContext): string {
  return commentPreviewText(body, (id) => personName(id, ctx));
}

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
    case 'needsPhoto':
      return [{ parts: fill(e.new === true ? H.sentences.photoOn : H.sentences.photoOff, {}) }];
    case 'completion.mode':
      return [{ parts: fill(e.new === 'all' ? H.sentences.modeAll : H.sentences.modeAny, {}) }];
    default:
      // M4: custom fields (`custom:{fieldId}`, meta fieldName/fieldType/oldLabel/newLabel).
      if (typeof e.field === 'string' && e.field.startsWith('custom:')) return customFieldBodies(e);
      // dueHasTime/startHasTime travel with dueAt/startAt; parentId, recurrence and the rest have
      // no sentence.
      return [];
  }
}

/** M4 sentences without the leading "{actor} " (eventSentences adds the actor). */
function m4(
  key: M4HistorySentenceKey,
  vars: Record<string, string>,
  bold: readonly string[] = [],
): SentencePart[] {
  return fill(H.m4[key].replace(/^\{actor\} /, ''), vars, bold);
}

/** A field value label from History meta, formatted for the reader (12B.5 display rules). */
export function fieldLabelForReader(label: string | null, type: string | null): string | null {
  if (label == null || label === '') return null;
  if (type === 'number') {
    const n = Number(label);
    return Number.isFinite(n) ? formatFieldNumber(n) : label;
  }
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(label)) return formatFieldDate(label);
  return label;
}

function customFieldBodies(e: HistoryEvent): Body[] {
  const field = metaString(e, 'fieldName') ?? H.deletedField;
  const type = metaString(e, 'fieldType');
  if (type === 'yesno')
    return [
      { parts: m4(e.new === true ? 'field_turned_on' : 'field_turned_off', { field }, ['field']) },
    ];
  const oldLabel = fieldLabelForReader(metaString(e, 'oldLabel'), type);
  const newLabel = fieldLabelForReader(metaString(e, 'newLabel'), type);
  if (newLabel && !oldLabel)
    return [{ parts: m4('field_set', { field, value: newLabel }, ['field']) }];
  if (!newLabel && oldLabel)
    return [{ parts: m4('field_cleared', { field, old: oldLabel }, ['field']) }];
  if (!newLabel && !oldLabel) return [];
  if (type === 'text') return [{ parts: m4('field_changed_text', { field }, ['field']) }];
  return [
    {
      parts: m4('field_changed', { field, old: oldLabel ?? '', new: newLabel ?? '' }, ['field']),
    },
  ];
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
  const m3Result = m3Bodies(e, ctx);
  if (m3Result) return m3Result;
  switch (e.type) {
    case 'task_created':
      return [{ parts: fill(H.sentences.created, {}) }];
    case 'status_moved': {
      // Names are resolved at write time (meta), so a later rename does not rewrite History.
      const newName = metaString(e, 'newName') ?? statusName(e.new, ctx.columns);
      if (e.meta?.forced === true)
        return [
          {
            parts: fill(H.sentences.completedForced, {
              n: String(metaNumber(e, 'doneCount') ?? 0),
              m: String(metaNumber(e, 'total') ?? 0),
            }),
          },
        ];
      if (e.meta?.noPhoto === true) return [{ parts: fill(H.sentences.withoutPhoto, {}) }];
      if (e.meta?.approved === true) return [{ parts: fill(H.sentences.approved, {}) }];
      if (e.meta?.reason === 'completed_by_all')
        return [{ parts: fill(H.sentences.completed, {}) }];
      const blockers = asStrings(e.meta?.openBlockerIds);
      if (blockers.length > 0 && e.meta?.newCategory === 'done') {
        const id = ctx.taskLabel?.(blockers[0] as string) ?? H.aBlocker;
        return [{ parts: fill(H.sentences.movedWhileBlocked, { new: newName, id }, ['new']) }];
      }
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
    case 'assignee_added': {
      const id = asString(e.new);
      if (id && id === e.actorId && id === ctx.viewerId)
        return [{ parts: fill(H.sentences.assignedYourself, {}) }];
      if (id && id === ctx.viewerId)
        return [{ parts: fill(H.sentences.assignedYou, { you: H.youLower }, ['you']) }];
      return [{ parts: fill(H.sentences.assigned, { name: personName(id, ctx) }, ['name']) }];
    }
    case 'assignee_removed': {
      const id = asString(e.old);
      if (e.meta?.self === true || (id && id === e.actorId))
        return [{ parts: fill(H.sentences.unassignedThemselves, {}), actor: personName(id, ctx) }];
      const template =
        e.meta?.reason === 'member_removed'
          ? H.sentences.unassignedRemoved
          : H.sentences.unassigned;
      return [{ parts: fill(template, { name: personName(id, ctx) }, ['name']) }];
    }
    case 'added_to_project': {
      const id = metaString(e, 'personId') ?? asString(e.new);
      const template =
        e.meta?.pending === true ? H.sentences.addedToProjectPending : H.sentences.addedToProject;
      return [{ parts: fill(template, { name: personName(id, ctx) }, ['name']) }];
    }
    case 'person_joined': {
      const id = metaString(e, 'personId') ?? asString(e.new);
      return [{ parts: fill(H.sentences.joined, {}), actor: personName(id, ctx) }];
    }
    case 'completed_by':
    case 'completion_undone': {
      const waitingFor = metaString(e, 'waitingFor');
      if (e.type === 'completed_by' && waitingFor)
        return [
          {
            parts: fill(H.sentences.finishedWaiting, { name: personName(waitingFor, ctx) }, [
              'name',
            ]),
          },
        ];
      // Anyone completes: the status move says it all (M1). Everyone completes: parts.
      if (e.meta?.mode !== 'all') return [];
      const vars = {
        n: String(metaNumber(e, 'done') ?? 0),
        m: String(metaNumber(e, 'total') ?? 0),
      };
      const template = e.type === 'completed_by' ? H.sentences.partDone : H.sentences.partUndone;
      return [{ parts: fill(template, vars) }];
    }
    case 'sent_back': {
      const reason = asString(e.new);
      return [
        {
          parts: reason
            ? fill(H.sentences.sentBackReason, { reason })
            : fill(H.sentences.sentBack, {}),
        },
      ];
    }
    case 'approver_changed': {
      const to = asString(e.new);
      if (!to) return [{ parts: fill(H.sentences.approverInherit, {}) }];
      if (to === NO_APPROVER) return [{ parts: fill(H.sentences.approverNone, {}) }];
      return [{ parts: fill(H.sentences.approverPerson, { name: personName(to, ctx) }, ['name']) }];
    }
    case 'link_added':
    case 'link_removed': {
      const type = metaString(e, 'relationType');
      if (type !== 'blocked_by' && type !== 'blocks' && type !== 'relates_to') return [];
      const otherProjectId = metaString(e, 'otherProjectId');
      const otherTaskId = metaString(e, 'otherTaskId');
      const shortId = metaString(e, 'otherShortId');
      const title = metaString(e, 'otherTitle');
      if (e.type === 'link_added' && type === 'blocked_by' && !shortId && !title)
        return [{ parts: fill(H.sentences.linkHidden, {}) }];
      const added = e.type === 'link_added';
      const task = added ? [shortId, title].filter(Boolean).join(' ') : (shortId ?? title ?? '');
      const template = added ? H.sentences.linkAdded[type] : H.sentences.linkRemoved[type];
      return [
        {
          parts: fill(template, { task }),
          ...(otherProjectId && otherTaskId
            ? { action: { kind: 'task' as const, projectId: otherProjectId, taskId: otherTaskId } }
            : {}),
        },
      ];
    }
    case 'comment_added': {
      const commentId = metaString(e, 'commentId');
      const parentAuthor = metaString(e, 'parentAuthorId');
      const action = commentId ? { action: { kind: 'comment' as const, commentId } } : {};
      if (parentAuthor)
        return [
          {
            parts: fill(H.sentences.replied, { name: personName(parentAuthor, ctx) }, ['name']),
            ...action,
          },
        ];
      return [{ parts: fill(H.sentences.commented, {}), ...action }];
    }
    case 'comment_edited':
      return [
        {
          parts: fill(H.sentences.commentEdited, {}),
          detail: {
            before: commentText(asString(e.old), ctx),
            after: commentText(asString(e.new), ctx),
          },
        },
      ];
    case 'comment_deleted':
      // A27 (revised): everyone sees that it was deleted; only its author sees the text.
      return [
        {
          parts: fill(H.sentences.commentDeleted, {}),
          ...(e.actorId && e.actorId === ctx.viewerId
            ? { detail: { before: commentText(asString(e.old), ctx), after: '' } }
            : {}),
        },
      ];
    case 'shared_whatsapp':
      return [{ parts: fill(H.sentences.shared, {}) }];
    // M4 (16.3): field clean-ups, imports and templates.
    case 'field_deleted': {
      const field = metaString(e, 'fieldName') ?? H.deletedField;
      const value = fieldLabelForReader(metaString(e, 'oldLabel'), metaString(e, 'fieldType'));
      return [{ parts: m4('field_deleted', { field, value: value ?? H.noneValue }, ['field']) }];
    }
    case 'field_option_deleted':
      return [
        {
          parts: m4(
            'field_option_deleted',
            { option: metaString(e, 'oldLabel') ?? '', field: metaString(e, 'fieldName') ?? '' },
            ['option', 'field'],
          ),
        },
      ];
    case 'task_imported': {
      const file = metaString(e, 'fileName') ?? '';
      const id = metaString(e, 'importRef');
      return [
        {
          parts: id
            ? m4('task_imported', { file, id }, ['file'])
            : m4('task_imported_no_id', { file }, ['file']),
        },
      ];
    }
    case 'created_from_template':
      return [
        {
          parts: m4('created_from_template', { template: metaString(e, 'templateName') ?? '' }, [
            'template',
          ]),
        },
      ];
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
  const automation = e.actorKind === 'automation' ? automationOf(e, ctx) : null;
  const actor = automation
    ? fill(H.m4.automation_actor, { rule: automation.ruleName })
        .map((x) => x.text)
        .join('')
    : actorName(e.actorId, e.actorKind, ctx);
  // "You": languages whose verb follows the person (French "avez", German "hast") swap it in.
  const byViewer = !automation && !!e.actorId && e.actorId === ctx.viewerId;
  return bodies(e, ctx).map((body, i) => {
    const rest = byViewer && !body.actor ? viewerVerbParts(body.parts, H.youVerbs) : body.parts;
    const parts: SentencePart[] = body.noActor
      ? capitalised(body.parts)
      : [{ text: body.actor ?? actor, bold: true }, { text: ' ' }, ...rest];
    return {
      key: `${e.id}:${i}`,
      eventId: e.id,
      actorId: e.actorId,
      atMs: e.atMs,
      parts,
      text: parts.map((p) => p.text).join(''),
      ...(body.detail ? { detail: body.detail } : {}),
      ...(body.action ? { action: body.action } : {}),
      ...(automation ? { automation } : {}),
    };
  });
}

/**
 * M4 (12B.10): rule name and the muted cause line "After Karan moved this to Review" ("After
 * you …" for your own change), from AutomationHistoryMeta.
 */
export function automationOf(
  e: HistoryEvent,
  ctx: SentenceContext,
): NonNullable<HistorySentence['automation']> {
  const ruleName = metaString(e, 'ruleName') ?? H.automation;
  const causeId = metaString(e, 'causeActorId');
  const causeType = metaString(e, 'causeType') ?? '';
  // "After you …" for your own change (12B.10).
  const name = !causeId ? null : causeId === ctx.viewerId ? H.youLower : personName(causeId, ctx);
  let cause: string | null = null;
  const text = (template: string, vars: Record<string, string>) =>
    fill(template, vars)
      .map((x) => x.text)
      .join('');
  if (name) {
    if (causeType === 'moved_to') {
      // "After Karan moved this to Review" (16.3); entries written before the server stamped
      // the status name fall back to saying what changed.
      const status = metaString(e, 'causeStatusName');
      cause = status
        ? text(H.m4.cause_moved, { name, status })
        : text(H.m4.cause_changed, { name, field: H.statusWord });
    } else if (causeType === 'created') cause = text(H.m4.cause_created, { name });
    else if (causeType === 'completed') cause = text(H.m4.cause_completed, { name });
    else if (causeType === 'subtasks_done') cause = text(H.m4.cause_subtasks_done, { name });
    else if (causeType.startsWith('field_changed')) {
      const key = causeType.split(':').slice(1).join(':');
      const custom = key.startsWith('custom:') ? key.slice(7) : null;
      const field =
        H.watched[key as keyof typeof H.watched] ??
        (custom ? ctx.fieldName?.(custom) : null) ??
        H.aField;
      cause = text(H.m4.cause_changed, { name, field });
    }
  }
  return { ruleId: e.actorId, ruleName, cause };
}

function capitalised(parts: SentencePart[]): SentencePart[] {
  const [first, ...rest] = parts;
  if (!first) return parts;
  return [{ ...first, text: first.text.charAt(0).toUpperCase() + first.text.slice(1) }, ...rest];
}

/** All sentences for a list of events, keeping the input order. */
export function historySentences(
  events: readonly HistoryEvent[],
  ctx: SentenceContext,
): HistorySentence[] {
  return events.flatMap((e) => eventSentences(e, ctx));
}

/** Filter kinds of T8 ("Comments" and "People" go live in M2). */
export type HistoryFilter = 'all' | 'status' | 'fields' | 'comments' | 'people';

const PEOPLE_EVENTS = new Set([
  'assignee_added',
  'assignee_removed',
  'added_to_project',
  'person_joined',
  'completed_by',
  'completion_undone',
  'approver_changed',
  'sent_back',
]);

export function matchesFilter(e: HistoryEvent, filter: HistoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'status') return e.type === 'status_moved';
  if (filter === 'comments') return e.type.startsWith('comment_');
  if (filter === 'people')
    return (
      PEOPLE_EVENTS.has(e.type) || (e.type === 'field_changed' && e.field === 'completion.mode')
    );
  // M3 (12A.18): time entries and repeat changes are field changes too.
  return (
    e.type === 'field_changed' ||
    // M4: field clean-ups are field changes (12B.18 T8).
    e.type === 'field_deleted' ||
    e.type === 'field_option_deleted' ||
    e.type.startsWith('tag_') ||
    e.type.startsWith('checklist_item_') ||
    e.type.startsWith('time_') ||
    e.type === 'recurrence_set' ||
    e.type === 'recurrence_changed' ||
    e.type === 'recurrence_stopped'
  );
}
