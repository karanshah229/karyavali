/**
 * Automation rules (M4, J1/E3; ux-spec 12B.7–12B.10, E71–E76, A76–A81;
 * decisions-log 2026-12-05 "M4 spec validated").
 *
 * A rule is one "When" (`trigger`), up to three "Only if" (`conditions`,
 * all must match) and one to three "Then" (`actions`, run in order). Up to
 * 10 rules per project; name 1–40 characters.
 *
 * Storage: `projects/{p}/rules/{ruleId}` (`RuleDoc`). The Owner writes;
 * Owners and Members read (Members see a read-only J20 list, decisions-log
 * M4 validation 1). Recent runs: `rules/{id}/runs/{runId}` (`RuleRunDoc`,
 * server-written, Owner-readable; the last day's and the newest 50).
 *
 * How rules run (server, inside onTaskWrite):
 * - Only a person's change to one task starts rules (`writeOriginOf` ===
 *   'person'). Rule writes, imports, repeats, Linked task updates, moves,
 *   template starter tasks and bulk settings actions never do, so loops are
 *   impossible.
 * - Rules run in `order`; each checks its conditions on the task as the
 *   earlier rules left it; one write per rule (stamped `serverWrite.kind:
 *   'rule'`). Actions that change nothing, or can't apply, are skipped.
 * - A rule never moves a blocked task into a Done status (A81), or one that has an approver
 *   (KD-94) or needs a photo (KD-91).
 * - "Archive the task" is offered only after a completion-type When
 *   (`ARCHIVE_TRIGGERS`; decisions-log M4 validation 2).
 * - A rule can run any number of times (KD-56). `too_often` is only on rules
 *   paused before that, and in old History and Inbox rows.
 * - A status, tag, field, option or person a rule uses going away pauses it
 *   (`pauseReasonFor`). Template rules that named a person start paused
 *   with `needs_person` (no Inbox row).
 */
import { approverOf, type ProjectForApprover, type TaskForApprover } from './approver';
import { needsPhoto } from './photos';
import { stampPatch, serverTimeOr, type Patch, type ServerTimeMarker } from './contracts';
import { fieldIdOfKey, fieldOptions, isValidFieldValue, liveFieldDef } from './fields';
import { addDays, dateOnlyInstantMs, parseYmd, ymdKey, zonedHm, zonedInstant } from './dates';
import { sortColumns } from './validation';
import {
  PRIORITIES,
  type Column,
  type FieldDef,
  type FieldValue,
  type PersonId,
  type Priority,
  type ServerWriteStamp,
  type StatusCategory,
  type WriteOrigin,
} from './types';

export const RULE_LIMITS = {
  maxRules: 10,
  maxConditions: 3,
  minActions: 1,
  maxActions: 3,
  name: 40,
  /** "In {n} days": 1–365. */
  maxDueDays: 365,
  /**
   * Run records younger than `runRecordMs` are always kept: they stop a repeated
   * delivery of the same change. Of the older ones the newest `keptRuns` stay (E72).
   */
  keptRuns: 50,
  runRecordMs: 86_400_000,
  /** J21 shows the newest 20. */
  shownRuns: 20,
  /** Max assignees a rule's "Assign…" can fill to (A22). */
  maxAssignees: 10,
} as const;

// ---------------------------------------------------------------- shapes

export const RULE_TRIGGER_TYPES = [
  'created',
  'moved_to',
  'completed',
  'subtasks_done',
  'field_changed',
] as const;
export type RuleTriggerType = (typeof RULE_TRIGGER_TYPES)[number];

/** Built-in fields a "A field changes" rule can watch; custom fields are `custom:{fieldId}`. */
export const RULE_WATCHED_FIELDS = ['priority', 'dueAt', 'tagIds', 'assigneeIds'] as const;
export type RuleWatchedField = (typeof RULE_WATCHED_FIELDS)[number] | `custom:${string}`;

export interface RuleTrigger {
  type: RuleTriggerType;
  /** moved_to: the status. */
  columnId?: string | null;
  /** field_changed: what changed. */
  field?: RuleWatchedField | null;
}

/** Whens after which "Archive the task" is offered (decisions-log M4 validation 2). */
export const ARCHIVE_TRIGGERS: readonly RuleTriggerType[] = ['completed', 'subtasks_done'];

export const RULE_CONDITION_KINDS = [
  'priority',
  'status',
  'has_tag',
  'no_tag',
  'assignee',
  'unassigned',
  'subtask',
  'not_subtask',
  'field',
] as const;
export type RuleConditionKind = (typeof RULE_CONDITION_KINDS)[number];

/** "The person who made the change" / "The creator" in person pickers. */
export const RULE_ACTOR = 'actor';
export const RULE_CREATOR = 'creator';

/** Ops of a custom-field condition, by type (12B.7 "Only if"). */
export const FIELD_CONDITION_OPS = [
  'is_any',
  'yes',
  'no',
  'gt',
  'lt',
  'eq',
  'empty',
  'has_value',
] as const;
export type FieldConditionOp = (typeof FIELD_CONDITION_OPS)[number];

/**
 * One "Only if". Values by kind:
 * - priority: `(Priority | 'none')[]` (one or more)
 * - status: column ids (one or more)
 * - has_tag / no_tag: a tag id
 * - assignee: a person id, or `'actor'` (the person who made the change)
 * - unassigned, subtask, not_subtask: none
 * - field: `fieldId` + `op`; Select `is_any` with option ids (`null` = Empty),
 *   Number `gt` / `lt` / `eq` with a number, any type `empty` / `has_value`,
 *   Yes or no `yes` / `no`.
 */
export interface RuleCondition {
  kind: RuleConditionKind;
  fieldId?: string | null;
  op?: FieldConditionOp | null;
  value?: unknown;
}

export const RULE_ACTION_KINDS = [
  'move',
  'priority',
  'add_tag',
  'remove_tag',
  'assign',
  'due',
  'field',
  'archive',
] as const;
export type RuleActionKind = (typeof RULE_ACTION_KINDS)[number];

export type RuleDueValue =
  { mode: 'today' } | { mode: 'tomorrow' } | { mode: 'in_days'; days: number } | { mode: 'remove' };

/**
 * One "Then". Values by kind:
 * - move: a column id
 * - priority: a Priority or null ("None")
 * - add_tag / remove_tag: a tag id
 * - assign: `'actor'`, `'creator'` or a person id
 * - due: `RuleDueValue`
 * - field: `fieldId` + a value of that type, or null ("Clear")
 * - archive: none
 */
export interface RuleAction {
  kind: RuleActionKind;
  fieldId?: string | null;
  value?: unknown;
}

export const RULE_STATES = ['active', 'paused'] as const;
export type RuleState = (typeof RULE_STATES)[number];

export const RULE_PAUSE_CODES = [
  'status_deleted',
  'tag_deleted',
  'field_deleted',
  'option_deleted',
  'person_left',
  /** Not set any more (KD-56). Kept so old rules, History and Inbox rows can be read. */
  'too_often',
  'needs_person',
] as const;
export type RulePauseCode = (typeof RULE_PAUSE_CODES)[number];

/** Why a rule is paused; `label` is the removed thing's name (status, tag, field, option, person). */
export interface RulePausedReason {
  code: RulePauseCode;
  label: string | null;
}

/** projects/{p}/rules/{ruleId} (E71). */
export interface RuleDoc<TS = unknown> {
  name: string;
  /** The J20 switch. A rule runs only when enabled and `state == 'active'`. */
  enabled: boolean;
  /** Fractional order key: run order and J20 order. */
  order: string;
  trigger: RuleTrigger;
  conditions: RuleCondition[];
  actions: RuleAction[];
  state: RuleState;
  pausedReason: RulePausedReason | null;
  createdAt: TS;
  updatedAt: TS;
  lastModifiedBy: PersonId;
}

/** What one applied action did (J21 "RECENT RUNS" line), with raw values for L2 rendering. */
export interface RuleAppliedAction {
  kind: RuleActionKind;
  /** Raw value (column id, person id, tag id, `YYYY-MM-DD`, field value...). */
  value: unknown;
  fieldId?: string | null;
  /** Server-side label (status / tag / field name, profile name, date). */
  label: string | null;
}

export const RULE_SKIP_REASONS = [
  'blocked',
  /** KD-94: it would finish a task that has an approver. */
  'needs_approval',
  /** KD-91: …or one that needs a photo. */
  'needs_photo',
  'assignees_full',
  'no_change',
  'task_gone',
  'not_member',
  'missing_reference',
] as const;
export type RuleSkipReason = (typeof RULE_SKIP_REASONS)[number];

/** projects/{p}/rules/{id}/runs/{runId} (E72). */
export interface RuleRunDoc<TS = unknown> {
  at: TS;
  taskId: string;
  shortId: string | null;
  title: string;
  outcome: 'done' | 'skipped';
  applied: RuleAppliedAction[];
  skipped: { kind: RuleActionKind; reason: RuleSkipReason }[];
  /** First skip reason when nothing applied ("Skipped: HOME-12 is blocked"). */
  skipReason: RuleSkipReason | null;
}

/** Is the rule running (switch on and not paused)? */
export function isRuleActive(rule: Pick<RuleDoc, 'enabled' | 'state'>): boolean {
  return rule.enabled && rule.state === 'active';
}

// ---------------------------------------------------------------- validation

export type RuleErrorCode =
  | 'name_too_long'
  | 'no_trigger'
  | 'choose_status'
  | 'choose_tag'
  | 'choose_person'
  | 'choose_value'
  | 'same_status'
  | 'changes_twice'
  | 'enter_number'
  | 'archive_not_allowed'
  | 'too_many_conditions'
  | 'too_many_actions'
  | 'no_actions'
  | 'invalid';

/** Where an error sits: the When, a condition or an action (by index), or the name. */
export interface RuleError {
  part: 'name' | 'trigger' | 'condition' | 'action' | 'rule';
  index: number | null;
  code: RuleErrorCode;
}

/** Project data the validator and engine need. */
export interface RuleProjectContext extends Pick<ProjectForApprover, 'approver' | 'ownerApprover'> {
  columns: readonly Column[];
  tags: Record<string, { name: string }>;
  fieldDefs?: Record<string, FieldDef<unknown>> | null;
  /** People in the project (Owner, Members, Viewers). */
  memberIds: readonly PersonId[];
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const PRIORITY_VALUES: readonly unknown[] = [...PRIORITIES, 'none'];

function personRef(v: unknown, allowCreator: boolean): boolean {
  return isStr(v) && (v === RULE_ACTOR || (allowCreator && v === RULE_CREATOR) || v.length <= 128);
}

/** What an action changes, to catch "changes {thing} twice". */
function actionTarget(a: RuleAction): string {
  switch (a.kind) {
    case 'move':
      return 'status';
    case 'priority':
      return 'priority';
    case 'add_tag':
    case 'remove_tag':
      return `tag:${String(a.value)}`;
    case 'assign':
      return `assign:${String(a.value)}`;
    case 'due':
      return 'due';
    case 'field':
      return `field:${String(a.fieldId)}`;
    case 'archive':
      return 'archive';
    default:
      return String(a.kind);
  }
}

/**
 * Validate a rule's shape, and (with `project`) that every status, tag,
 * field, option and person it names exists. Shared by J21 (inline errors,
 * "Save" stays disabled) and the Functions (backstop). Returns [] when valid.
 */
export function validateRule(
  rule: Pick<RuleDoc, 'name' | 'trigger' | 'conditions' | 'actions'>,
  project?: RuleProjectContext,
): RuleError[] {
  const errors: RuleError[] = [];
  const push = (part: RuleError['part'], index: number | null, code: RuleErrorCode) =>
    errors.push({ part, index, code });
  if (typeof rule.name !== 'string' || rule.name.trim().length > RULE_LIMITS.name)
    push('name', null, 'name_too_long');

  const t = rule.trigger;
  const columnOk = (id: unknown) =>
    isStr(id) && (!project || project.columns.some((c) => c.id === id));
  const tagOk = (id: unknown) => isStr(id) && (!project || id in project.tags);
  const fieldDef = (id: unknown): FieldDef<unknown> | null | undefined =>
    !isStr(id) ? null : project ? liveFieldDef(project.fieldDefs, id) : undefined;
  const memberOk = (id: unknown, allowCreator: boolean) =>
    personRef(id, allowCreator) &&
    (!project ||
      id === RULE_ACTOR ||
      (allowCreator && id === RULE_CREATOR) ||
      project.memberIds.includes(id as string));

  if (!t || !(RULE_TRIGGER_TYPES as readonly unknown[]).includes(t.type))
    push('trigger', null, 'no_trigger');
  else if (t.type === 'moved_to' && !columnOk(t.columnId)) push('trigger', null, 'choose_status');
  else if (t.type === 'field_changed') {
    const f = t.field;
    const custom = fieldIdOfKey(f);
    const ok =
      (RULE_WATCHED_FIELDS as readonly unknown[]).includes(f) ||
      (custom !== null && fieldDef(custom) !== null);
    if (!ok) push('trigger', null, 'choose_value');
  }

  const conditions = Array.isArray(rule.conditions) ? rule.conditions : [];
  if (conditions.length > RULE_LIMITS.maxConditions) push('rule', null, 'too_many_conditions');
  conditions.forEach((c, i) => {
    switch (c?.kind) {
      case 'priority':
        if (
          !Array.isArray(c.value) ||
          c.value.length === 0 ||
          !c.value.every((v) => PRIORITY_VALUES.includes(v))
        )
          push('condition', i, 'choose_value');
        break;
      case 'status':
        if (!Array.isArray(c.value) || c.value.length === 0 || !c.value.every(columnOk))
          push('condition', i, 'choose_status');
        break;
      case 'has_tag':
      case 'no_tag':
        if (!tagOk(c.value)) push('condition', i, 'choose_tag');
        break;
      case 'assignee':
        if (!memberOk(c.value, false)) push('condition', i, 'choose_person');
        break;
      case 'unassigned':
      case 'subtask':
      case 'not_subtask':
        break;
      case 'field': {
        const def = fieldDef(c.fieldId);
        if (def === null) {
          push('condition', i, 'choose_value');
          break;
        }
        const op = c.op;
        if (op === 'empty' || op === 'has_value') {
          if (def && def.type === 'yesno') push('condition', i, 'choose_value');
          break;
        }
        if (op === 'yes' || op === 'no') {
          if (def && def.type !== 'yesno') push('condition', i, 'choose_value');
          break;
        }
        if (op === 'gt' || op === 'lt' || op === 'eq') {
          if (def && def.type !== 'number') push('condition', i, 'choose_value');
          else if (typeof c.value !== 'number' || !Number.isFinite(c.value))
            push('condition', i, 'enter_number');
          break;
        }
        if (op === 'is_any') {
          const vals = Array.isArray(c.value) ? (c.value as unknown[]) : [];
          const opts = def ? fieldOptions(def).map((o) => o.id) : null;
          if (
            (def && def.type !== 'select') ||
            vals.length === 0 ||
            !vals.every((v) => v === null || (isStr(v) && (!opts || opts.includes(v))))
          )
            push('condition', i, 'choose_value');
          break;
        }
        push('condition', i, 'choose_value');
        break;
      }
      default:
        push('condition', i, 'invalid');
    }
  });

  const actions = Array.isArray(rule.actions) ? rule.actions : [];
  if (actions.length < RULE_LIMITS.minActions) push('rule', null, 'no_actions');
  if (actions.length > RULE_LIMITS.maxActions) push('rule', null, 'too_many_actions');
  const seen = new Set<string>();
  actions.forEach((a, i) => {
    switch (a?.kind) {
      case 'move':
        if (!columnOk(a.value)) push('action', i, 'choose_status');
        else if (t?.type === 'moved_to' && a.value === t.columnId) push('action', i, 'same_status');
        break;
      case 'priority':
        if (!(a.value === null || (PRIORITIES as readonly unknown[]).includes(a.value)))
          push('action', i, 'choose_value');
        break;
      case 'add_tag':
      case 'remove_tag':
        if (!tagOk(a.value)) push('action', i, 'choose_tag');
        break;
      case 'assign':
        if (!memberOk(a.value, true)) push('action', i, 'choose_person');
        break;
      case 'due': {
        const v = a.value as Partial<RuleDueValue> | null | undefined;
        const ok =
          !!v &&
          (v.mode === 'today' ||
            v.mode === 'tomorrow' ||
            v.mode === 'remove' ||
            (v.mode === 'in_days' &&
              Number.isInteger((v as { days?: unknown }).days) &&
              (v as { days: number }).days >= 1 &&
              (v as { days: number }).days <= RULE_LIMITS.maxDueDays));
        if (!ok) push('action', i, 'choose_value');
        break;
      }
      case 'field': {
        const def = fieldDef(a.fieldId);
        if (def === null) push('action', i, 'choose_value');
        else if (
          a.value !== null &&
          a.value !== undefined &&
          def &&
          !isValidFieldValue(def, a.value)
        )
          push('action', i, def.type === 'number' ? 'enter_number' : 'choose_value');
        else if (a.value === undefined) push('action', i, 'choose_value');
        break;
      }
      case 'archive':
        if (!t || !ARCHIVE_TRIGGERS.includes(t.type)) {
          const doneMove =
            t?.type === 'moved_to' &&
            !!project &&
            project.columns.find((c) => c.id === t.columnId)?.category === 'done';
          const doneMoveUnknown = t?.type === 'moved_to' && !project;
          if (!doneMove && !doneMoveUnknown) push('action', i, 'archive_not_allowed');
        }
        break;
      default:
        push('action', i, 'invalid');
        return;
    }
    const target = actionTarget(a);
    if (seen.has(target)) push('action', i, 'changes_twice');
    seen.add(target);
  });
  return errors;
}

/** Is "Archive the task" offered for this When (decisions-log M4 validation 2)? */
export function archiveAllowed(
  trigger: RuleTrigger | null | undefined,
  columns: readonly Column[],
): boolean {
  if (!trigger) return false;
  if (ARCHIVE_TRIGGERS.includes(trigger.type)) return true;
  return (
    trigger.type === 'moved_to' &&
    columns.find((c) => c.id === trigger.columnId)?.category === 'done'
  );
}

// ---------------------------------------------------------------- write contracts

export interface RuleInput {
  name?: string | null;
  enabled?: boolean;
  trigger: RuleTrigger;
  conditions?: readonly RuleCondition[];
  actions: readonly RuleAction[];
}

/**
 * Name of a rule saved with an empty name (and the Name field's placeholder): its sentence, or
 * when that is over 40 characters, its start cut at the last whole word with "…", the ellipsis
 * included in the 40 ("When all subtasks are done, move the…", never "…move the tas"). A
 * sentence with no space in its second half is cut at 39 characters.
 */
export function defaultRuleName(sentence: string): string {
  const s = sentence.trim();
  const max = RULE_LIMITS.name;
  if (s.length <= max) return s;
  let room = s.slice(0, max - 1);
  // Never keep half of a character that takes two UTF-16 units (an emoji in a name).
  if (/[\uD800-\uDBFF]$/u.test(room)) room = room.slice(0, -1);
  const space = s[max - 1] === ' ' ? room.length : room.lastIndexOf(' ');
  const cut = space >= max / 2 ? room.slice(0, space) : room;
  return `${cut.replace(/[\s,;:.]+$/u, '')}…`;
}

/** Thrown when a rule doesn't validate (`errors` say where). */
export class RuleValidationError extends Error {
  constructor(readonly errors: RuleError[]) {
    super(`rule invalid: ${errors.map((e) => `${e.part}${e.index ?? ''}:${e.code}`).join(', ')}`);
    this.name = 'RuleValidationError';
  }
}

function cleanRule(input: RuleInput) {
  return {
    trigger: {
      type: input.trigger.type,
      columnId: input.trigger.columnId ?? null,
      field: input.trigger.field ?? null,
    },
    conditions: (input.conditions ?? []).map((c) => ({
      kind: c.kind,
      fieldId: c.fieldId ?? null,
      op: c.op ?? null,
      value: c.value ?? null,
    })),
    actions: input.actions.map((a) => ({
      kind: a.kind,
      fieldId: a.fieldId ?? null,
      value: a.value ?? null,
    })),
  };
}

/**
 * A new rule doc (J21 "Save"). `order` = after the last rule
 * (keyBetween(last, null)). Name falls back to the sentence (pass
 * `ruleSentence(...)`). Throws RuleValidationError.
 */
export function buildRule<TS = ServerTimeMarker>(
  input: RuleInput & { order: string; sentence: string },
  project: RuleProjectContext,
  actorId: PersonId,
  now?: TS,
): RuleDoc<TS> {
  const t = serverTimeOr(now);
  const name = input.name?.trim() || defaultRuleName(input.sentence);
  const rule = { name, ...cleanRule(input) };
  const errors = validateRule(rule, project);
  if (errors.length) throw new RuleValidationError(errors);
  return {
    ...rule,
    enabled: input.enabled ?? true,
    order: input.order,
    state: 'active',
    pausedReason: null,
    createdAt: t,
    updatedAt: t,
    lastModifiedBy: actorId,
  };
}

/**
 * Edit a rule (J21 "Save"). Saving a valid rule clears a pause (the Owner
 * fixed the highlighted part). Throws RuleValidationError.
 */
export function updateRule<TS = ServerTimeMarker>(
  input: RuleInput & { sentence: string },
  project: RuleProjectContext,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const name = input.name?.trim() || defaultRuleName(input.sentence);
  const rule = { name, ...cleanRule(input) };
  const errors = validateRule(rule, project);
  if (errors.length) throw new RuleValidationError(errors);
  return stampPatch(actorId, serverTimeOr(now), {
    ...rule,
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    state: 'active',
    pausedReason: null,
  });
}

/**
 * The J20 switch. Turning a paused rule on is allowed directly only for
 * `too_often` (12B.7); other pauses need J21 (`updateRule`). Returns null
 * when the switch can't turn it on.
 */
export function setRuleEnabled<TS = ServerTimeMarker>(
  rule: Pick<RuleDoc, 'state' | 'pausedReason'>,
  enabled: boolean,
  actorId: PersonId,
  now?: TS,
): Patch<TS> | null {
  if (!enabled) return stampPatch(actorId, serverTimeOr(now), { enabled: false });
  if (rule.state === 'paused' && rule.pausedReason?.code !== 'too_often') return null;
  return stampPatch(actorId, serverTimeOr(now), {
    enabled: true,
    state: 'active',
    pausedReason: null,
  });
}

/** Reorder (drag / "Move up" / "Move down"): pass the new order key. */
export function moveRule<TS = ServerTimeMarker>(
  order: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  return stampPatch(actorId, serverTimeOr(now), { order });
}

// ---------------------------------------------------------------- references and pausing

export interface RuleReferences {
  columnIds: string[];
  tagIds: string[];
  fieldIds: string[];
  /** fieldId -> option ids. */
  optionIds: Record<string, string[]>;
  personIds: string[];
}

/** Every status, tag, field, option and person a rule names. */
export function ruleReferences(
  rule: Pick<RuleDoc, 'trigger' | 'conditions' | 'actions'>,
): RuleReferences {
  const r: RuleReferences = {
    columnIds: [],
    tagIds: [],
    fieldIds: [],
    optionIds: {},
    personIds: [],
  };
  const add = (list: string[], v: unknown) => {
    if (isStr(v) && !list.includes(v)) list.push(v);
  };
  const addOption = (fieldId: string, v: unknown) => {
    if (!isStr(v)) return;
    const list = (r.optionIds[fieldId] ??= []);
    if (!list.includes(v)) list.push(v);
  };
  const t = rule.trigger;
  if (t?.type === 'moved_to') add(r.columnIds, t.columnId);
  if (t?.type === 'field_changed') {
    const f = fieldIdOfKey(t.field);
    if (f) add(r.fieldIds, f);
  }
  for (const c of rule.conditions ?? []) {
    if (c.kind === 'status' && Array.isArray(c.value))
      for (const v of c.value as unknown[]) add(r.columnIds, v);
    if (c.kind === 'has_tag' || c.kind === 'no_tag') add(r.tagIds, c.value);
    if (c.kind === 'assignee' && c.value !== RULE_ACTOR) add(r.personIds, c.value);
    if (c.kind === 'field' && isStr(c.fieldId)) {
      add(r.fieldIds, c.fieldId);
      if (c.op === 'is_any' && Array.isArray(c.value))
        for (const v of c.value as unknown[]) addOption(c.fieldId, v);
    }
  }
  for (const a of rule.actions ?? []) {
    if (a.kind === 'move') add(r.columnIds, a.value);
    if (a.kind === 'add_tag' || a.kind === 'remove_tag') add(r.tagIds, a.value);
    if (a.kind === 'assign' && a.value !== RULE_ACTOR && a.value !== RULE_CREATOR)
      add(r.personIds, a.value);
    if (a.kind === 'field' && isStr(a.fieldId)) {
      add(r.fieldIds, a.fieldId);
      const def = a.value;
      if (isStr(def)) addOption(a.fieldId, def);
    }
  }
  return r;
}

/** Things that went away in one settings change, with names for the pause label. */
export interface RemovedReferences {
  columns?: readonly { id: string; name: string }[];
  tags?: readonly { id: string; name: string }[];
  fields?: readonly { id: string; name: string }[];
  options?: readonly { fieldId: string; id: string; name: string }[];
  people?: readonly { id: string; name: string | null }[];
}

/**
 * The pause a rule needs after these removals, or null when it uses none of
 * them. Select-action values count as options: setting a deleted option is
 * a missing reference.
 */
export function pauseReasonFor(
  rule: Pick<RuleDoc, 'trigger' | 'conditions' | 'actions'>,
  removed: RemovedReferences,
): RulePausedReason | null {
  const refs = ruleReferences(rule);
  const col = removed.columns?.find((c) => refs.columnIds.includes(c.id));
  if (col) return { code: 'status_deleted', label: col.name };
  const tag = removed.tags?.find((t) => refs.tagIds.includes(t.id));
  if (tag) return { code: 'tag_deleted', label: tag.name };
  const field = removed.fields?.find((f) => refs.fieldIds.includes(f.id));
  if (field) return { code: 'field_deleted', label: field.name };
  const opt = removed.options?.find((o) => refs.optionIds[o.fieldId]?.includes(o.id));
  if (opt) return { code: 'option_deleted', label: opt.name };
  const person = removed.people?.find((p) => refs.personIds.includes(p.id));
  if (person) return { code: 'person_left', label: person.name };
  return null;
}

/** J20 "Paused: {reason}" text (English; the app owns final strings, names via L2). */
export function pausedReasonText(reason: RulePausedReason | null | undefined): string | null {
  if (!reason) return null;
  const l = reason.label ?? '';
  switch (reason.code) {
    case 'status_deleted':
      return `the status ${l} was deleted`;
    case 'tag_deleted':
      return `the tag ${l} was deleted`;
    case 'field_deleted':
      return `the field ${l} was deleted`;
    case 'option_deleted':
      return `the option ${l} was deleted`;
    case 'person_left':
      return `${l || 'Someone'} isn't in the project anymore`;
    case 'too_often':
      return 'it ran too often';
    case 'needs_person':
      return 'choose a person for it';
    default:
      return null;
  }
}

/**
 * Remove every specific person from a rule (saving a template, E80): the
 * person in "Assign…" / "Is assigned to…" becomes empty (null). Returns the
 * rule and whether anything was removed (then it starts paused `needs_person`).
 */
export function stripRulePeople<R extends Pick<RuleDoc, 'conditions' | 'actions'>>(
  rule: R,
): { rule: R; strippedPerson: boolean } {
  let stripped = false;
  const conditions = (rule.conditions ?? []).map((c) => {
    if (c.kind === 'assignee' && c.value !== RULE_ACTOR) {
      stripped = true;
      return { ...c, value: null };
    }
    return c;
  });
  const actions = (rule.actions ?? []).map((a) => {
    if (a.kind === 'assign' && a.value !== RULE_ACTOR && a.value !== RULE_CREATOR) {
      stripped = true;
      return { ...a, value: null };
    }
    return a;
  });
  return { rule: { ...rule, conditions, actions }, strippedPerson: stripped };
}

// ---------------------------------------------------------------- who made a write

type Doc = Record<string, unknown>;
const isSet = (v: unknown): boolean => v !== undefined && v !== null;

function stampOf(d: Doc | null): ServerWriteStamp | null {
  const s = d?.serverWrite as ServerWriteStamp | null | undefined;
  return s && typeof s === 'object' && typeof s.id === 'string' ? s : null;
}

function noteCodeSetNow(b: Doc | null, a: Doc, code: string): boolean {
  const na = a.serverNote as { code?: unknown; at?: unknown } | null | undefined;
  if (na?.code !== code) return false;
  const nb = b?.serverNote as
    { code?: unknown; at?: { toMillis?: () => number } } | null | undefined;
  if (!nb || nb.code !== code) return true;
  const ms = (x: unknown) =>
    x && typeof (x as { toMillis?: unknown }).toMillis === 'function'
      ? (x as { toMillis(): number }).toMillis()
      : x;
  return ms(nb.at) !== ms(na.at);
}

/**
 * Who made this task write, as far as rules care (12B.7). Only `person`
 * starts rules. A server stamp (`serverWrite`) that changed in this write
 * names a rule or bulk write; `serverOrigin` / `origin` / `movedFrom` name
 * repeats, template starter tasks, imports and moves on create; Linked tasks
 * are `mirror`; P8 number moves and "Remove and unassign" are `bulk`.
 */
export function writeOriginOf(before: Doc | null, after: Doc | null): WriteOrigin {
  if (!after) return 'system';
  if (after.kind === 'mirror' || before?.kind === 'mirror') return 'mirror';
  if (isSet(after.movedTo)) return 'move';
  if (!before) {
    if (isSet(after.movedFrom)) return 'move';
    if (after.serverOrigin === 'recurrence') return 'recurrence';
    if (after.origin === 'import') return 'import';
    if (after.origin === 'template') return 'template';
    const s = stampOf(after);
    if (s) return s.kind;
    return 'person';
  }
  const sa = stampOf(after);
  const sb = stampOf(before);
  if (sa && sa.id !== sb?.id) return sa.kind;
  if (
    noteCodeSetNow(before, after, 'number_changed') ||
    noteCodeSetNow(before, after, 'member_removed')
  )
    return 'bulk';
  return 'person';
}

/** Origins that never start rules (everything but a person's own change). */
export const NON_RULE_ORIGINS: readonly WriteOrigin[] = [
  'rule',
  'import',
  'recurrence',
  'mirror',
  'move',
  'template',
  'bulk',
  'system',
];

// ---------------------------------------------------------------- engine

/** The task as rules see it (the fields rules read and write). */
export interface RuleTask {
  title?: unknown;
  kind?: unknown;
  columnId?: unknown;
  statusCategory?: unknown;
  priority?: unknown;
  tagIds?: unknown;
  assigneeIds?: unknown;
  creatorId?: unknown;
  parentId?: unknown;
  dueAt?: unknown;
  dueHasTime?: unknown;
  dueDate?: unknown;
  fields?: unknown;
  archived?: unknown;
  deletedAt?: unknown;
  openBlockerCount?: unknown;
  completion?: unknown;
  approver?: unknown;
  needsPhoto?: unknown;
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];
const fieldsOf = (t: RuleTask | null): Record<string, unknown> =>
  t?.fields && typeof t.fields === 'object' ? (t.fields as Record<string, unknown>) : {};
const msOf = (v: unknown): number | null =>
  v == null
    ? null
    : typeof v === 'number'
      ? v
      : typeof (v as { toMillis?: unknown }).toMillis === 'function'
        ? (v as { toMillis(): number }).toMillis()
        : null;

function categoryOf(
  columns: readonly Column[],
  columnId: unknown,
  fallback?: unknown,
): StatusCategory | null {
  const c = columns.find((x) => x.id === columnId);
  if (c) return c.category;
  return fallback === 'open' || fallback === 'in_progress' || fallback === 'done' ? fallback : null;
}

function sameList(a: unknown, b: unknown): boolean {
  const x = strings(a);
  const y = strings(b);
  return x.length === y.length && x.every((v) => y.includes(v));
}

/** What a person's write did to a task, in rule terms. */
export interface RuleEvents {
  created: boolean;
  /** Entered this status from another (null when the status didn't change). */
  movedTo: string | null;
  /** Entered a Done status from one that isn't Done. */
  completed: boolean;
  /** Watched fields that changed (`RuleWatchedField`). */
  changed: string[];
}

/**
 * Rule events of one task write (status types from `columns`, so a
 * server-side statusCategory correction alone is no event).
 */
export function ruleEventsOf(
  before: RuleTask | null,
  after: RuleTask,
  columns: readonly Column[],
): RuleEvents {
  if (!before) {
    return { created: true, movedTo: null, completed: false, changed: [] };
  }
  const moved = before.columnId !== after.columnId && typeof after.columnId === 'string';
  const wasDone = categoryOf(columns, before.columnId, before.statusCategory) === 'done';
  const isDone = categoryOf(columns, after.columnId, after.statusCategory) === 'done';
  const changed: string[] = [];
  if ((before.priority ?? null) !== (after.priority ?? null)) changed.push('priority');
  if (
    msOf(before.dueAt) !== msOf(after.dueAt) ||
    (isSet(after.dueAt) && before.dueHasTime !== after.dueHasTime)
  )
    changed.push('dueAt');
  if (!sameList(before.tagIds, after.tagIds)) changed.push('tagIds');
  if (!sameList(before.assigneeIds, after.assigneeIds)) changed.push('assigneeIds');
  const bf = fieldsOf(before);
  const af = fieldsOf(after);
  for (const id of new Set([...Object.keys(bf), ...Object.keys(af)]))
    if ((bf[id] ?? null) !== (af[id] ?? null)) changed.push(`custom:${id}`);
  return {
    created: false,
    movedTo: moved ? (after.columnId as string) : null,
    completed: moved && isDone && !wasDone,
    changed,
  };
}

/** Does the When match these events? (`subtasks_done` is matched by the caller on the parent.) */
export function triggerMatches(trigger: RuleTrigger, events: RuleEvents): boolean {
  switch (trigger.type) {
    case 'created':
      return events.created;
    case 'moved_to':
      return !!events.movedTo && events.movedTo === trigger.columnId;
    case 'completed':
      return events.completed;
    case 'field_changed':
      return !!trigger.field && events.changed.includes(trigger.field);
    case 'subtasks_done':
      return false;
    default:
      return false;
  }
}

/** Do all "Only if" match the task as it is now (after earlier rules)? */
export function conditionsMatch(
  conditions: readonly RuleCondition[],
  task: RuleTask,
  ctx: { causeActorId: string | null; fieldDefs?: Record<string, FieldDef<unknown>> | null },
): boolean {
  return conditions.every((c) => {
    switch (c.kind) {
      case 'priority': {
        const p = (task.priority as string | null | undefined) ?? 'none';
        return Array.isArray(c.value) && c.value.includes(p);
      }
      case 'status':
        return Array.isArray(c.value) && c.value.includes(task.columnId);
      case 'has_tag':
        return strings(task.tagIds).includes(c.value as string);
      case 'no_tag':
        return !strings(task.tagIds).includes(c.value as string);
      case 'assignee': {
        const who = c.value === RULE_ACTOR ? ctx.causeActorId : (c.value as string | null);
        return !!who && strings(task.assigneeIds).includes(who);
      }
      case 'unassigned':
        return strings(task.assigneeIds).length === 0;
      case 'subtask':
        return isStr(task.parentId);
      case 'not_subtask':
        return !isStr(task.parentId);
      case 'field': {
        const def = isStr(c.fieldId) ? liveFieldDef(ctx.fieldDefs, c.fieldId) : null;
        if (!def) return false;
        const v = fieldsOf(task)[c.fieldId as string];
        const empty = v === undefined || v === null;
        switch (c.op) {
          case 'empty':
            return empty;
          case 'has_value':
            return !empty;
          case 'yes':
            return v === true;
          case 'no':
            return v !== true;
          case 'gt':
            return typeof v === 'number' && typeof c.value === 'number' && v > c.value;
          case 'lt':
            return typeof v === 'number' && typeof c.value === 'number' && v < c.value;
          case 'eq':
            return typeof v === 'number' && typeof c.value === 'number' && v === c.value;
          case 'is_any':
            return Array.isArray(c.value) && (empty ? c.value.includes(null) : c.value.includes(v));
          default:
            return false;
        }
      }
      default:
        return false;
    }
  });
}

/** One rule's changes to the task, before they are written (server converts to Firestore). */
export interface RuleChange {
  columnId?: string;
  statusCategory?: StatusCategory;
  /** Leaving Done clears completion (as a person's move does). */
  clearCompletion?: boolean;
  priority?: Priority | null;
  tagIds?: string[];
  assigneeIds?: string[];
  /** Due date: ms instant, or null to remove. */
  dueAtMs?: number | null;
  dueHasTime?: boolean;
  dueDate?: string | null;
  /** Custom fields to set, and to clear. */
  setFields?: Record<string, FieldValue>;
  clearFields?: string[];
  archived?: true;
}

export interface RulePlan {
  change: RuleChange;
  applied: RuleAppliedAction[];
  skipped: { kind: RuleActionKind; reason: RuleSkipReason }[];
  /** The task as this rule leaves it (the next rule checks its conditions on this). */
  next: RuleTask;
}

export interface RuleActionContext extends RuleProjectContext {
  causeActorId: string | null;
  /** Today in the project Owner's time zone (`YYYY-MM-DD`) and that zone (A90). */
  todayKey: string;
  timeZone: string;
  /** Profile names for labels (optional). */
  personName?: (id: string) => string | null;
}

/**
 * Plan a rule's actions on the task (as earlier rules left it). Actions that
 * would change nothing, or can't apply, are skipped with a reason; nothing is
 * written for them.
 */
export function planRuleActions(
  actions: readonly RuleAction[],
  task: RuleTask,
  ctx: RuleActionContext,
): RulePlan {
  const change: RuleChange = {};
  const applied: RuleAppliedAction[] = [];
  const skipped: RulePlan['skipped'] = [];
  const next: RuleTask = { ...task, fields: { ...fieldsOf(task) } };
  const skip = (kind: RuleActionKind, reason: RuleSkipReason) => skipped.push({ kind, reason });
  const columns = sortColumns(ctx.columns);
  for (const a of actions) {
    switch (a.kind) {
      case 'move': {
        const col = columns.find((c) => c.id === a.value);
        if (!col) {
          skip('move', 'missing_reference');
          break;
        }
        if (next.columnId === col.id) {
          skip('move', 'no_change');
          break;
        }
        const wasDone = categoryOf(columns, next.columnId, next.statusCategory) === 'done';
        if (col.category === 'done' && !wasDone && Number(next.openBlockerCount ?? 0) > 0) {
          skip('move', 'blocked');
          break;
        }
        // KD-94: only a person finishes a task that has an approver.
        if (col.category === 'done' && !wasDone && approverOf(next as TaskForApprover, ctx)) {
          skip('move', 'needs_approval');
          break;
        }
        if (col.category === 'done' && !wasDone && needsPhoto(next as TaskForApprover)) {
          skip('move', 'needs_photo');
          break;
        }
        change.columnId = col.id;
        change.statusCategory = col.category;
        if (wasDone && col.category !== 'done') change.clearCompletion = true;
        next.columnId = col.id;
        next.statusCategory = col.category;
        applied.push({ kind: 'move', value: col.id, label: col.name });
        break;
      }
      case 'priority': {
        const p = (a.value ?? null) as Priority | null;
        if ((next.priority ?? null) === p) {
          skip('priority', 'no_change');
          break;
        }
        change.priority = p;
        next.priority = p;
        applied.push({ kind: 'priority', value: p, label: p });
        break;
      }
      case 'add_tag':
      case 'remove_tag': {
        const id = a.value as string;
        if (!(id in ctx.tags)) {
          skip(a.kind, 'missing_reference');
          break;
        }
        const tags = strings(next.tagIds);
        const has = tags.includes(id);
        if ((a.kind === 'add_tag') === has) {
          skip(a.kind, 'no_change');
          break;
        }
        const list = a.kind === 'add_tag' ? [...tags, id] : tags.filter((x) => x !== id);
        change.tagIds = list;
        next.tagIds = list;
        applied.push({ kind: a.kind, value: id, label: ctx.tags[id]?.name ?? null });
        break;
      }
      case 'assign': {
        const who =
          a.value === RULE_ACTOR
            ? ctx.causeActorId
            : a.value === RULE_CREATOR
              ? isStr(next.creatorId)
                ? next.creatorId
                : null
              : (a.value as string | null);
        if (!who) {
          skip('assign', 'missing_reference');
          break;
        }
        const list = strings(next.assigneeIds);
        if (list.includes(who)) {
          skip('assign', 'no_change');
          break;
        }
        if (a.value !== RULE_ACTOR && a.value !== RULE_CREATOR && !ctx.memberIds.includes(who)) {
          skip('assign', 'not_member');
          break;
        }
        if (list.length >= RULE_LIMITS.maxAssignees) {
          skip('assign', 'assignees_full');
          break;
        }
        change.assigneeIds = [...list, who];
        next.assigneeIds = change.assigneeIds;
        applied.push({ kind: 'assign', value: who, label: ctx.personName?.(who) ?? null });
        break;
      }
      case 'due': {
        const v = a.value as RuleDueValue;
        if (v?.mode === 'remove') {
          if (!isSet(next.dueAt)) {
            skip('due', 'no_change');
            break;
          }
          change.dueAtMs = null;
          change.dueHasTime = false;
          change.dueDate = null;
          next.dueAt = null;
          next.dueDate = null;
          applied.push({ kind: 'due', value: null, label: null });
          break;
        }
        const today = parseYmd(ctx.todayKey);
        if (!today || !v) {
          skip('due', 'missing_reference');
          break;
        }
        const add = v.mode === 'today' ? 0 : v.mode === 'tomorrow' ? 1 : v.days;
        const day = ymdKey(addDays(today, add));
        const hasTime = next.dueHasTime === true && isSet(next.dueAt);
        let ms: number;
        if (hasTime) {
          const hm = zonedHm(msOf(next.dueAt) ?? 0, ctx.timeZone);
          ms = zonedInstant(addDays(today, add), hm, ctx.timeZone);
        } else ms = dateOnlyInstantMs(day);
        if (msOf(next.dueAt) === ms) {
          skip('due', 'no_change');
          break;
        }
        change.dueAtMs = ms;
        change.dueHasTime = hasTime;
        change.dueDate = hasTime ? null : day;
        next.dueAt = ms;
        next.dueHasTime = hasTime;
        next.dueDate = hasTime ? null : day;
        applied.push({ kind: 'due', value: day, label: day });
        break;
      }
      case 'field': {
        const id = a.fieldId as string;
        const def = isStr(id) ? liveFieldDef(ctx.fieldDefs, id) : null;
        if (!def) {
          skip('field', 'missing_reference');
          break;
        }
        const fields = next.fields as Record<string, unknown>;
        const cur = fields[id];
        const val = a.value ?? null;
        if (val === null) {
          if (cur === undefined || cur === null) {
            skip('field', 'no_change');
            break;
          }
          change.clearFields = [...(change.clearFields ?? []), id];
          if (change.setFields) delete change.setFields[id];
          delete fields[id];
          applied.push({ kind: 'field', fieldId: id, value: null, label: def.name });
          break;
        }
        if (!isValidFieldValue(def, val)) {
          skip('field', 'missing_reference');
          break;
        }
        if (cur === val) {
          skip('field', 'no_change');
          break;
        }
        change.setFields = { ...(change.setFields ?? {}), [id]: val };
        fields[id] = val;
        applied.push({ kind: 'field', fieldId: id, value: val, label: def.name });
        break;
      }
      case 'archive': {
        if (next.archived === true) {
          skip('archive', 'no_change');
          break;
        }
        change.archived = true;
        next.archived = true;
        applied.push({ kind: 'archive', value: true, label: null });
        break;
      }
      default:
        break;
    }
  }
  return { change, applied, skipped, next };
}

/** Is the task one rules may act on (live, unarchived, not a Linked task)? */
export function ruleTaskEligible(task: RuleTask | null | undefined): boolean {
  return !!task && task.kind !== 'mirror' && !isSet(task.deletedAt) && task.archived !== true;
}

/** `serverWrite` stamp of a rule's write (History actor "Automation "{rule}""). */
export function ruleWriteStamp(input: {
  ruleId: string;
  runId: string;
  ruleName: string;
  causeActorId: string | null;
  causeEventId: string | null;
  causeType: string | null;
  /** moved_to: the status name at run time ("After {name} moved this to {status}"). */
  causeStatusName?: string | null;
}): ServerWriteStamp {
  return {
    kind: 'rule',
    id: input.runId,
    ruleId: input.ruleId,
    runId: input.runId,
    ruleName: input.ruleName,
    causeActorId: input.causeActorId,
    causeEventId: input.causeEventId,
    causeType: input.causeType,
    causeStatusName: input.causeStatusName ?? null,
  };
}

/** The cause line kind for History ("After {name} moved this to {status}"…). */
export function ruleCauseType(trigger: RuleTrigger): string {
  if (trigger.type === 'field_changed') return `field_changed:${trigger.field ?? ''}`;
  return trigger.type;
}

/** The status name a "moves to a status" trigger names, for the History cause line (16.3). */
export function ruleCauseStatusName(
  trigger: RuleTrigger,
  columns: readonly { id: string; name: string }[],
): string | null {
  if (trigger.type !== 'moved_to') return null;
  return columns.find((c) => c.id === trigger.columnId)?.name ?? null;
}

// ---------------------------------------------------------------- sentence

export interface RuleNames {
  status: (columnId: string) => string | null;
  tag: (tagId: string) => string | null;
  person: (personId: string) => string | null;
  field: (fieldId: string) => FieldDef<unknown> | null;
}

const plain = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';

/**
 * The words of `ruleSentence`, so the app can pass its own language (D16). `{placeholders}` are
 * filled in; `RULE_SENTENCE_EN` is the default.
 */
export const RULE_SENTENCE_EN = {
  when: {
    created: 'When a task is created',
    moved_to: 'When a task moves to {status}',
    completed: 'When a task is completed',
    subtasks_done: 'When all subtasks are done',
    field_changed: 'When {field} changes',
    none: 'Choose what starts this rule.',
  },
  watched: {
    priority: 'priority',
    dueAt: 'the due date',
    tagIds: 'tags',
    assigneeIds: 'assignees',
  },
  priority: { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low', none: 'None' },
  cond: {
    priority: 'priority is {list}',
    status: 'status is {list}',
    has_tag: 'it has the tag {tag}',
    no_tag: "it doesn't have the tag {tag}",
    assigneeActor: 'it is assigned to the person who made the change',
    assignee: 'it is assigned to {name}',
    unassigned: 'it has no assignees',
    subtask: 'it is a subtask',
    not_subtask: "it isn't a subtask",
    empty: '{field} is empty',
    has_value: '{field} has a value',
    yes: '{field} is Yes',
    no: '{field} is No',
    gt: '{field} is more than {value}',
    lt: '{field} is less than {value}',
    eq: '{field} is {value}',
    is_any: '{field} is {list}',
    emptyValue: 'empty',
    unknown: '{field} is …',
  },
  act: {
    move: 'move the task to {status}',
    priority: 'set priority to {priority}',
    priorityNone: 'remove the priority',
    add_tag: 'add the tag {tag}',
    remove_tag: 'remove the tag {tag}',
    assignActor: 'assign the person who made the change',
    assignCreator: 'assign the creator',
    assign: 'assign {name}',
    dueUnset: 'set the due date to …',
    dueRemove: 'remove the due date',
    dueToday: 'set the due date to today',
    dueTomorrow: 'set the due date to tomorrow',
    dueInDay: 'set the due date to in 1 day',
    dueInDays: 'set the due date to in {n} days',
    clear: 'clear {field}',
    turnOn: 'turn on {field}',
    turnOff: 'turn off {field}',
    set: 'set {field} to {value}',
    archive: 'archive the task',
  },
  /** Lists: "A, B or C", "A, B and C". */
  listSep: ', ',
  or: '{items} or {last}',
  and: '{items} and {last}',
  ifPart: ', if {conditions}',
  sentence: '{when}{if}, {actions}.',
};

/** Same keys as `RULE_SENTENCE_EN`, any language. */
export type RuleSentenceText = {
  [K in keyof typeof RULE_SENTENCE_EN]: (typeof RULE_SENTENCE_EN)[K] extends string
    ? string
    : { [J in keyof (typeof RULE_SENTENCE_EN)[K]]: string };
};

/** Fills `{key}` in one pass (values are never re-read as templates). */
function fillRule(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * The rule as one sentence (J20 rows, J21 summary, default name):
 * "When a task moves to Review, if priority is High or Urgent, assign Amit
 * and set the due date to in 2 days." The app passes its language's words (`text`) and
 * renders names with L2; missing parts read "…".
 */
export function ruleSentence(
  rule: Pick<RuleDoc, 'trigger' | 'conditions' | 'actions'>,
  names: RuleNames,
  text: RuleSentenceText = RULE_SENTENCE_EN,
): string {
  const T = text;
  const q = (s: string | null | undefined) => s || '…';
  const f = fillRule;
  const list = (items: string[], tpl: string): string =>
    items.length <= 1
      ? (items[0] ?? '')
      : f(tpl, { items: items.slice(0, -1).join(T.listSep), last: items[items.length - 1] ?? '' });
  const priorityLabel = (p: string): string => (T.priority as Record<string, string>)[p] ?? p;
  const t = rule.trigger;
  let when: string;
  switch (t?.type) {
    case 'created':
      when = T.when.created;
      break;
    case 'moved_to':
      when = f(T.when.moved_to, { status: q(t.columnId ? names.status(t.columnId) : null) });
      break;
    case 'completed':
      when = T.when.completed;
      break;
    case 'subtasks_done':
      when = T.when.subtasks_done;
      break;
    case 'field_changed': {
      const custom = fieldIdOfKey(t.field);
      const label = custom
        ? names.field(custom)?.name
        : t.field
          ? (T.watched as Record<string, string>)[t.field]
          : null;
      when = f(T.when.field_changed, { field: q(label) });
      break;
    }
    default:
      return T.when.none;
  }
  const conds = (rule.conditions ?? []).map((c) => {
    switch (c.kind) {
      case 'priority':
        return f(T.cond.priority, { list: list(strings(c.value).map(priorityLabel), T.or) });
      case 'status':
        return f(T.cond.status, {
          list: list(
            strings(c.value).map((id) => q(names.status(id))),
            T.or,
          ),
        });
      case 'has_tag':
        return f(T.cond.has_tag, { tag: q(isStr(c.value) ? names.tag(c.value) : null) });
      case 'no_tag':
        return f(T.cond.no_tag, { tag: q(isStr(c.value) ? names.tag(c.value) : null) });
      case 'assignee':
        return c.value === RULE_ACTOR
          ? T.cond.assigneeActor
          : f(T.cond.assignee, { name: q(isStr(c.value) ? names.person(c.value) : null) });
      case 'unassigned':
        return T.cond.unassigned;
      case 'subtask':
        return T.cond.subtask;
      case 'not_subtask':
        return T.cond.not_subtask;
      case 'field': {
        const def = isStr(c.fieldId) ? names.field(c.fieldId) : null;
        const field = q(def?.name);
        switch (c.op) {
          case 'empty':
            return f(T.cond.empty, { field });
          case 'has_value':
            return f(T.cond.has_value, { field });
          case 'yes':
            return f(T.cond.yes, { field });
          case 'no':
            return f(T.cond.no, { field });
          case 'gt':
            return f(T.cond.gt, { field, value: plain(c.value) });
          case 'lt':
            return f(T.cond.lt, { field, value: plain(c.value) });
          case 'eq':
            return f(T.cond.eq, { field, value: plain(c.value) });
          case 'is_any':
            return f(T.cond.is_any, {
              field,
              list: list(
                (Array.isArray(c.value) ? c.value : []).map((v) =>
                  v === null
                    ? T.cond.emptyValue
                    : q(fieldOptions(def).find((o) => o.id === v)?.name),
                ),
                T.or,
              ),
            });
          default:
            return f(T.cond.unknown, { field });
        }
      }
      default:
        return '…';
    }
  });
  const acts = (rule.actions ?? []).map((a) => {
    switch (a.kind) {
      case 'move':
        return f(T.act.move, { status: q(isStr(a.value) ? names.status(a.value) : null) });
      case 'priority':
        return a.value
          ? f(T.act.priority, { priority: priorityLabel(plain(a.value)) })
          : T.act.priorityNone;
      case 'add_tag':
        return f(T.act.add_tag, { tag: q(isStr(a.value) ? names.tag(a.value) : null) });
      case 'remove_tag':
        return f(T.act.remove_tag, { tag: q(isStr(a.value) ? names.tag(a.value) : null) });
      case 'assign':
        return a.value === RULE_ACTOR
          ? T.act.assignActor
          : a.value === RULE_CREATOR
            ? T.act.assignCreator
            : f(T.act.assign, { name: q(isStr(a.value) ? names.person(a.value) : null) });
      case 'due': {
        const v = a.value as RuleDueValue | null;
        if (!v) return T.act.dueUnset;
        if (v.mode === 'remove') return T.act.dueRemove;
        if (v.mode === 'today') return T.act.dueToday;
        if (v.mode === 'tomorrow') return T.act.dueTomorrow;
        return f(v.days === 1 ? T.act.dueInDay : T.act.dueInDays, { n: v.days });
      }
      case 'field': {
        const def = isStr(a.fieldId) ? names.field(a.fieldId) : null;
        const field = q(def?.name);
        if (a.value === null || a.value === undefined) return f(T.act.clear, { field });
        if (def?.type === 'yesno') return f(a.value ? T.act.turnOn : T.act.turnOff, { field });
        const label =
          def?.type === 'select'
            ? fieldOptions(def).find((o) => o.id === a.value)?.name
            : plain(a.value);
        return f(T.act.set, { field, value: q(label) });
      }
      case 'archive':
        return T.act.archive;
      default:
        return '…';
    }
  });
  return f(T.sentence, {
    when,
    if: conds.length ? f(T.ifPart, { conditions: list(conds, T.and) }) : '',
    actions: list(acts.length ? acts : ['…'], T.and),
  });
}

/** The J20 empty-state examples (12B.8), prefilled and unsaved. */
export function ruleExamples(columns: readonly Column[]): { key: string; rule: RuleInput }[] {
  const sorted = sortColumns(columns);
  const done = sorted.find((c) => c.category === 'done');
  const progress = sorted.find((c) => c.category === 'in_progress');
  const out: { key: string; rule: RuleInput }[] = [];
  if (done)
    out.push({
      key: 'subtasks-done',
      rule: { trigger: { type: 'subtasks_done' }, actions: [{ kind: 'move', value: done.id }] },
    });
  if (progress)
    out.push({
      key: 'assign-mover',
      rule: {
        trigger: { type: 'moved_to', columnId: progress.id },
        actions: [{ kind: 'assign', value: RULE_ACTOR }],
      },
    });
  out.push({
    key: 'urgent-due',
    rule: {
      trigger: { type: 'field_changed', field: 'priority' },
      conditions: [{ kind: 'priority', value: ['urgent'] }],
      actions: [{ kind: 'due', value: { mode: 'today' } }],
    },
  });
  return out;
}

/** Rule queries (E71/E72). Runs: newest first, J21 shows `RULE_LIMITS.shownRuns`. */
export const RULE_QUERIES = {
  rules: { collection: 'projects/{projectId}/rules', where: [], orderBy: [['order', 'asc']] },
  runs: {
    collection: 'projects/{projectId}/rules/{ruleId}/runs',
    where: [],
    orderBy: [['at', 'desc']],
    limit: RULE_LIMITS.shownRuns,
  },
} as const;
