/**
 * J21 rule builder state (ux-spec 12B.7, 12B.9): the draft (name, When, Only if, Then, On), the
 * choices each part offers, edits as a reducer, and validation mapped to the row it belongs to
 * (shared `validateRule`). Pure, unit-tested (rule-draft.test.ts).
 */
import {
  archiveAllowed,
  fieldIdOfKey,
  fieldOptions,
  liveFieldDef,
  pausedReasonText,
  RULE_ACTOR,
  RULE_CREATOR,
  RULE_LIMITS,
  RULE_WATCHED_FIELDS,
  ruleSentence,
  validateRule,
  type FieldDef,
  type RuleAction,
  type RuleActionKind,
  type RuleCondition,
  type RuleConditionKind,
  type RuleDoc,
  type RuleError,
  type RuleInput,
  type RuleNames,
  type RulePausedReason,
  type RuleProjectContext,
  type RuleTrigger,
  type RuleTriggerType,
} from '@karyavali/shared';

import { fmt } from '@/i18n';

import { RS } from '../strings';

export type RuleDraft = {
  name: string;
  enabled: boolean;
  trigger: RuleTrigger | null;
  conditions: RuleCondition[];
  actions: RuleAction[];
};

export const EMPTY_DRAFT: RuleDraft = {
  name: '',
  enabled: true,
  trigger: null,
  conditions: [],
  actions: [],
};

/** J21 starting point from a saved rule, an example or nothing. */
export function draftFrom(
  rule?:
    Pick<RuleDoc, 'name' | 'enabled' | 'trigger' | 'conditions' | 'actions'> | RuleInput | null,
): RuleDraft {
  if (!rule) return { ...EMPTY_DRAFT };
  return {
    name: rule.name ?? '',
    enabled: rule.enabled ?? true,
    trigger: { ...rule.trigger },
    conditions: (rule.conditions ?? []).map((c) => ({ ...c })),
    actions: (rule.actions ?? []).map((a) => ({ ...a })),
  };
}

/** The draft as the shared builders take it (`trigger` must be set). */
export function draftToInput(d: RuleDraft): RuleInput {
  return {
    name: d.name,
    enabled: d.enabled,
    trigger: d.trigger ?? { type: 'created' },
    conditions: d.conditions,
    actions: d.actions,
  };
}

/** Has anything changed from where J21 started ("Discard changes?")? */
export function draftChanged(a: RuleDraft, b: RuleDraft): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

// ---------- keys (testIDs and menu choices) ----------

export const WHEN_KEYS: Record<RuleTriggerType, string> = {
  created: 'created',
  moved_to: 'moved',
  completed: 'completed',
  subtasks_done: 'subtasks-done',
  field_changed: 'field-changed',
};

const CONDITION_KEYS: Record<Exclude<RuleConditionKind, 'field'>, string> = {
  priority: 'priority',
  status: 'status',
  has_tag: 'has-tag',
  no_tag: 'no-tag',
  assignee: 'assignee',
  unassigned: 'unassigned',
  subtask: 'subtask',
  not_subtask: 'not-subtask',
};

const ACTION_KEYS: Record<Exclude<RuleActionKind, 'field'>, string> = {
  move: 'move',
  priority: 'priority',
  add_tag: 'add-tag',
  remove_tag: 'remove-tag',
  assign: 'assign',
  due: 'due',
  archive: 'archive',
};

export function conditionKey(c: Pick<RuleCondition, 'kind' | 'fieldId'>): string {
  return c.kind === 'field' ? `field-${c.fieldId ?? ''}` : CONDITION_KEYS[c.kind];
}

export function actionKey(a: Pick<RuleAction, 'kind' | 'fieldId'>): string {
  return a.kind === 'field' ? `field-${a.fieldId ?? ''}` : ACTION_KEYS[a.kind];
}

export type Choice<T> = { key: string; label: string; value: T; detail?: string };

type FieldDefs = Record<string, FieldDef<unknown>> | null | undefined;
type LiveField = [string, FieldDef<unknown>];

function live(defs: FieldDefs): LiveField[] {
  return Object.entries(defs ?? {})
    .filter(([, d]) => d && d.deletedAt == null)
    .sort(([, a], [, b]) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
}

/** The When list (12B.7). */
export function whenChoices(): Choice<RuleTriggerType>[] {
  return [
    {
      key: WHEN_KEYS.created,
      label: RS.when.created,
      detail: RS.when.createdHelp,
      value: 'created',
    },
    { key: WHEN_KEYS.moved_to, label: RS.when.moved_to, value: 'moved_to' },
    {
      key: WHEN_KEYS.completed,
      label: RS.when.completed,
      detail: RS.when.completedHelp,
      value: 'completed',
    },
    {
      key: WHEN_KEYS.subtasks_done,
      label: RS.when.subtasks_done,
      detail: RS.when.subtasksHelp,
      value: 'subtasks_done',
    },
    { key: WHEN_KEYS.field_changed, label: RS.when.field_changed, value: 'field_changed' },
  ];
}

/** "A field changes" second list: Priority, Due date, Tags, Assignees, then custom fields. */
export function watchedFieldChoices(defs: FieldDefs): Choice<string>[] {
  return [
    ...RULE_WATCHED_FIELDS.map((f) => ({ key: f, label: RS.watched[f], value: f as string })),
    ...live(defs).map(([id, d]) => ({ key: `custom-${id}`, label: d.name, value: `custom:${id}` })),
  ];
}

/** The Only if list (custom fields last, by name). */
export function conditionChoices(defs: FieldDefs): Choice<RuleCondition>[] {
  const kinds: Exclude<RuleConditionKind, 'field'>[] = [
    'priority',
    'status',
    'has_tag',
    'no_tag',
    'assignee',
    'unassigned',
    'subtask',
    'not_subtask',
  ];
  return [
    ...kinds.map((kind) => ({
      key: CONDITION_KEYS[kind],
      label: RS.conditions[kind],
      value: defaultCondition(kind),
    })),
    ...live(defs).map(([id, d]) => ({
      key: `field-${id}`,
      label: fmt(RS.conditions.field, { field: d.name }),
      value: defaultCondition('field', id, d),
    })),
  ];
}

/** The Then list. "Archive the task" only after completion-type Whens (decisions-log M4 #2). */
export function actionChoices(
  trigger: RuleTrigger | null,
  ctx: Pick<RuleProjectContext, 'columns' | 'fieldDefs'>,
): Choice<RuleAction>[] {
  const kinds: Exclude<RuleActionKind, 'field' | 'archive'>[] = [
    'move',
    'priority',
    'add_tag',
    'remove_tag',
    'assign',
    'due',
  ];
  const out: Choice<RuleAction>[] = kinds.map((kind) => ({
    key: ACTION_KEYS[kind],
    label: RS.actions[kind],
    value: { kind },
  }));
  for (const [id, d] of live(ctx.fieldDefs))
    out.push({
      key: `field-${id}`,
      label: fmt(RS.actions.field, { field: d.name }),
      value: { kind: 'field', fieldId: id },
    });
  if (archiveAllowed(trigger, ctx.columns))
    out.push({ key: ACTION_KEYS.archive, label: RS.actions.archive, value: { kind: 'archive' } });
  return out;
}

/** A new condition before its value is picked (validation asks for the value). */
export function defaultCondition(
  kind: RuleConditionKind,
  fieldId?: string,
  def?: Pick<FieldDef<unknown>, 'type'>,
): RuleCondition {
  switch (kind) {
    case 'priority':
    case 'status':
      return { kind, value: [] };
    case 'unassigned':
    case 'subtask':
    case 'not_subtask':
      return { kind };
    case 'field':
      if (def?.type === 'select') return { kind, fieldId, op: 'is_any', value: [] };
      if (def?.type === 'yesno') return { kind, fieldId, op: 'yes' };
      if (def?.type === 'number') return { kind, fieldId, op: 'gt', value: null };
      return { kind, fieldId, op: 'has_value' };
    default:
      return { kind, value: null };
  }
}

/** Parts that need no value: picking them from the list is enough. */
export function needsValue(part: RuleCondition | RuleAction): boolean {
  if ('op' in part || part.kind === 'field') return true;
  return !['unassigned', 'subtask', 'not_subtask', 'archive'].includes(part.kind);
}

// ---------- reducer ----------

export type DraftEdit =
  | { type: 'name'; name: string }
  | { type: 'enabled'; enabled: boolean }
  | { type: 'trigger'; trigger: RuleTrigger }
  | { type: 'addCondition'; condition: RuleCondition }
  | { type: 'setCondition'; index: number; condition: RuleCondition }
  | { type: 'removeCondition'; index: number }
  | { type: 'addAction'; action: RuleAction }
  | { type: 'setAction'; index: number; action: RuleAction }
  | { type: 'removeAction'; index: number }
  | { type: 'moveAction'; index: number; by: -1 | 1 }
  | { type: 'reset'; draft: RuleDraft };

export function editDraft(d: RuleDraft, e: DraftEdit): RuleDraft {
  switch (e.type) {
    case 'name':
      return { ...d, name: e.name.slice(0, RULE_LIMITS.name) };
    case 'enabled':
      return { ...d, enabled: e.enabled };
    case 'trigger':
      return { ...d, trigger: e.trigger };
    case 'addCondition':
      return d.conditions.length >= RULE_LIMITS.maxConditions
        ? d
        : { ...d, conditions: [...d.conditions, e.condition] };
    case 'setCondition':
      return { ...d, conditions: d.conditions.map((c, i) => (i === e.index ? e.condition : c)) };
    case 'removeCondition':
      return { ...d, conditions: d.conditions.filter((_, i) => i !== e.index) };
    case 'addAction':
      return d.actions.length >= RULE_LIMITS.maxActions
        ? d
        : { ...d, actions: [...d.actions, e.action] };
    case 'setAction':
      return { ...d, actions: d.actions.map((a, i) => (i === e.index ? e.action : a)) };
    case 'removeAction':
      return { ...d, actions: d.actions.filter((_, i) => i !== e.index) };
    case 'moveAction': {
      const j = e.index + e.by;
      if (j < 0 || j >= d.actions.length) return d;
      const actions = [...d.actions];
      const moved = actions[e.index] as RuleAction;
      actions[e.index] = actions[j] as RuleAction;
      actions[j] = moved;
      return { ...d, actions };
    }
    case 'reset':
      return e.draft;
    default:
      return d;
  }
}

// ---------- validation ----------

/** Errors of the draft (empty when "Save" can be tapped, apart from the When). */
export function draftErrorList(d: RuleDraft, ctx: RuleProjectContext): RuleError[] {
  return validateRule(
    {
      name: d.name,
      trigger: d.trigger as RuleTrigger,
      conditions: d.conditions,
      actions: d.actions,
    },
    ctx,
  );
}

/** "Save" is enabled when there is a When and at least one valid Then, and nothing is broken. */
export function canSaveDraft(d: RuleDraft, ctx: RuleProjectContext): boolean {
  return !!d.trigger && d.actions.length > 0 && draftErrorList(d, ctx).length === 0;
}

/** The error code on one row (When = 'trigger'). */
export function rowError(
  errors: readonly RuleError[],
  part: 'trigger' | 'condition' | 'action',
  index: number | null = null,
): RuleError | null {
  return errors.find((e) => e.part === part && (part === 'trigger' || e.index === index)) ?? null;
}

/** Inline text of an error (12B.9 validation list). */
export function errorText(
  error: RuleError | null,
  d: RuleDraft,
  names: Pick<RuleNames, 'status' | 'tag' | 'person' | 'field'>,
): string | null {
  if (!error) return null;
  switch (error.code) {
    case 'choose_status':
      return RS.errors.choose_status;
    case 'choose_tag':
      return RS.errors.choose_tag;
    case 'choose_person':
      return RS.errors.choose_person;
    case 'enter_number':
      return RS.errors.enter_number;
    case 'archive_not_allowed':
      return RS.errors.archive_not_allowed;
    case 'name_too_long':
      return RS.errors.name_too_long;
    case 'same_status':
      return fmt(RS.errors.same_status, {
        status: (d.trigger?.columnId && names.status(d.trigger.columnId)) || '…',
      });
    case 'changes_twice': {
      const a = error.index !== null ? d.actions[error.index] : null;
      return fmt(RS.errors.changes_twice, { thing: a ? thingOf(a, names) : '…' });
    }
    default:
      return RS.errors.choose_value;
  }
}

function thingOf(a: RuleAction, names: Pick<RuleNames, 'tag' | 'person' | 'field'>): string {
  switch (a.kind) {
    case 'move':
      return RS.errors.thingStatus;
    case 'priority':
      return RS.errors.thingPriority;
    case 'due':
      return RS.errors.thingDue;
    case 'archive':
      return RS.errors.thingArchive;
    case 'add_tag':
    case 'remove_tag':
      return (typeof a.value === 'string' && names.tag(a.value)) || '…';
    case 'assign':
      return personName(a.value, names) || '…';
    case 'field':
      return (a.fieldId && names.field(a.fieldId)?.name) || '…';
    default:
      return '…';
  }
}

function personName(v: unknown, names: Pick<RuleNames, 'person'>): string | null {
  if (v === RULE_ACTOR) return RS.actions.actor;
  if (v === RULE_CREATOR) return RS.actions.creator;
  return typeof v === 'string' ? names.person(v) : null;
}

// ---------- labels ----------

/** The When row value ("A task moves to Review"), or null before a choice. */
export function whenLabel(t: RuleTrigger | null, names: RuleNames): string | null {
  if (!t) return null;
  switch (t.type) {
    case 'moved_to':
      return `${RS.when.moved_to.replace('a status', '')}${
        (t.columnId && names.status(t.columnId)) || '…'
      }`;
    case 'field_changed': {
      const custom = fieldIdOfKey(t.field);
      const label = custom
        ? names.field(custom)?.name
        : t.field
          ? RS.watched[t.field as keyof typeof RS.watched]
          : null;
      return `${label || '…'} changes`;
    }
    default:
      return RS.when[t.type];
  }
}

/** Sentence of one condition or action row ("Priority is High or Urgent"). */
export function partLabel(
  part: { kind: 'condition'; value: RuleCondition } | { kind: 'action'; value: RuleAction },
  names: RuleNames,
): string {
  const rule =
    part.kind === 'condition'
      ? { trigger: { type: 'created' as const }, conditions: [part.value], actions: [] }
      : { trigger: { type: 'created' as const }, conditions: [], actions: [part.value] };
  // Only the condition or the action: the sentence frame is left out.
  const body = ruleSentence(rule, names, {
    ...RS.sentence,
    ifPart: '{conditions}',
    sentence: part.kind === 'condition' ? '{if}' : '{actions}',
  });
  // "it has the tag Urgent" → "Has the tag Urgent".
  const subject = RS.sentenceSubject;
  const cleaned = subject && body.startsWith(subject) ? body.slice(subject.length) : body;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/** The rule as one sentence in the app's language (J20 rows, J21 summary, default name). */
export function ruleText(
  rule: Pick<RuleDoc, 'trigger' | 'conditions' | 'actions'>,
  names: RuleNames,
): string {
  return ruleSentence(rule, names, RS.sentence);
}

/** Why a rule paused ("the tag Urgent was deleted"), with names as this phone shows them. */
export function pausedReason(reason: RulePausedReason | null | undefined): string | null {
  if (!reason) return null;
  const label = reason.label ?? '';
  const text =
    reason.code === 'person_left'
      ? fmt(RS.paused.person_left, { label: label || RS.paused.someone })
      : reason.code in RS.paused
        ? fmt(RS.paused[reason.code as keyof typeof RS.paused] as string, { label })
        : pausedReasonText(reason);
  return text || null;
}

/** J20 "Paused: {reason}". */
export function pausedText(reason: RulePausedReason | null | undefined): string | null {
  const text = pausedReason(reason);
  return text ? fmt(RS.paused.prefix, { reason: text }) : null;
}

/** Names for sentences and pickers from the project and the person directory. */
export function ruleNames(
  ctx: Pick<RuleProjectContext, 'columns' | 'tags' | 'fieldDefs'>,
  person: (id: string) => string | null,
): RuleNames {
  return {
    status: (id) => ctx.columns.find((c) => c.id === id)?.name ?? null,
    tag: (id) => ctx.tags[id]?.name ?? null,
    person,
    field: (id) => liveFieldDef(ctx.fieldDefs, id),
  };
}

/** Option choices of a Select field (conditions add "Empty" = null). */
export function optionChoices(
  def: Pick<FieldDef<unknown>, 'type' | 'options'> | null,
  withEmpty: boolean,
): Choice<string | null>[] {
  const opts: Choice<string | null>[] = fieldOptions(def).map((o) => ({
    key: o.id,
    label: o.name,
    value: o.id,
  }));
  return withEmpty ? [...opts, { key: 'empty', label: RS.conditions.empty, value: null }] : opts;
}

/** Toggle a value in a multi-pick list ("is any of"). */
export function toggleValue<T>(list: readonly T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}
