/**
 * Project History sentences (ux-spec §16.3 "Member history", J12/J13), from
 * projects/{p}/audit events (shared `ProjectHistoryMeta`). Pure; names bold.
 */
import { NO_APPROVER, type FieldType } from '@karyavali/shared';

import type { SentencePart } from '@/features/history/domain/history-sentences';
import { viewerVerbTemplate } from '@/features/history/domain/viewer-verbs';
import { historyStrings } from '@/features/history/strings';
import { IES } from '@/features/import-export/strings';
import { pausedReason } from '@/features/rules/domain/rule-draft';
import { fmt } from '@/i18n';
import { section } from '@/i18n/section';

import { MS } from '../strings';

export type ProjectEventLike = {
  id: string;
  type: string;
  actorId: string | null;
  old: unknown;
  new: unknown;
  meta: Record<string, unknown> | null;
};

export type ProjectSentence = {
  key: string;
  actorId: string | null;
  parts: SentencePart[];
  text: string;
};

type Ctx = { viewerId: string | null; nameOf(personId: string): string | null };

const H = section(() => MS.history);

function person(id: unknown, ctx: Ctx): string {
  if (typeof id !== 'string' || !id) return H.someone;
  if (id === ctx.viewerId) return H.you;
  return ctx.nameOf(id) ?? H.someone;
}

function roleWord(role: unknown): string {
  return role === 'viewer' ? H.roleViewer : H.roleMember;
}

/** J13 filter (12B.18): the Owner's "All" · "People" · "Fields and rules". */
export type ProjectHistoryFilter = 'all' | 'people' | 'fields';
export const PROJECT_HISTORY_FILTERS: readonly ProjectHistoryFilter[] = ['all', 'people', 'fields'];

const PEOPLE_TYPES = new Set([
  'member_added',
  'member_joined',
  'member_role_changed',
  'member_removed',
  'member_left',
  'task_person_added',
  'owner_transferred',
  'default_completion_changed',
  'default_assignee_changed',
  'approver_changed',
]);

/** People events (M2) vs field, rule, import and template events (16.3 M4). */
export function matchesProjectFilter(type: string, filter: ProjectHistoryFilter): boolean {
  if (filter === 'all') return true;
  return filter === 'people' ? PEOPLE_TYPES.has(type) : !PEOPLE_TYPES.has(type);
}

const BOLD = new Set(['actor', 'name', 'field', 'rule']);

/** Splits a template into parts, bolding {actor}, {name}, {field} and {rule} (16.3). */
function build(
  template: string,
  vars: Record<string, string | number>,
  bold: ReadonlySet<string> = BOLD,
): SentencePart[] {
  const parts: SentencePart[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    if (m.index > last) parts.push({ text: template.slice(last, m.index) });
    const key = m[1] ?? '';
    const value = key in vars ? String(vars[key]) : m[0];
    parts.push(bold.has(key) ? { text: value, bold: true } : { text: value });
    last = m.index + m[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

function metaPerson(e: ProjectEventLike): unknown {
  return e.meta?.personId ?? e.new ?? e.old;
}

/** One sentence per event; unknown types are skipped (newer server, older app). */
export function projectHistorySentence(e: ProjectEventLike, ctx: Ctx): ProjectSentence | null {
  const actor = person(e.actorId, ctx);
  let template: string;
  const vars: Record<string, string | number> = { actor };
  let bold: ReadonlySet<string> = BOLD;
  switch (e.type) {
    case 'member_added':
      template = e.meta?.state === 'pending' ? H.addedPending : H.added;
      vars.name = person(metaPerson(e), ctx);
      vars.role = roleWord(e.meta?.role);
      break;
    case 'member_joined':
      template = H.joined;
      vars.name = person(e.meta?.personId ?? e.actorId, ctx);
      break;
    case 'member_role_changed':
      template = H.roleChanged;
      vars.name = person(e.meta?.personId, ctx);
      vars.role = roleWord(e.new);
      break;
    case 'member_removed': {
      const n = Number(e.meta?.unassignedCount ?? 0);
      template = n > 0 ? H.removedUnassigned : H.removed;
      vars.name = person(e.meta?.personId ?? e.old, ctx);
      vars.n = n;
      break;
    }
    case 'member_left':
      template = H.left;
      vars.name = person(e.meta?.personId ?? e.actorId, ctx);
      break;
    // KD-103
    case 'task_person_added': {
      const id = metaPerson(e);
      // Took the task themselves, or the number changed: nobody to name as the one who assigned.
      const assigned = !!e.actorId && e.actorId !== id && !!e.meta?.taskId;
      template = assigned ? H.taskPerson : H.taskPersonNeutral;
      vars.name = person(id, ctx);
      break;
    }
    case 'owner_transferred':
      template = H.owner;
      vars.name = person(e.meta?.toPersonId ?? e.new, ctx);
      break;
    case 'default_completion_changed':
      template = e.new === 'all' ? H.defaultAll : H.defaultAny;
      break;
    // KD-41
    case 'default_assignee_changed':
      if (e.new === 'creator') template = H.defaultAssigneeCreator;
      else if (typeof e.new === 'string' && e.new) {
        template = H.defaultAssigneePerson;
        vars.name = person(e.new, ctx);
      } else template = H.defaultAssigneeNone;
      break;
    // KD-94
    case 'approver_changed':
      if (e.meta?.account) {
        // It follows from the Owner's account, so nobody is named as the one who did it here.
        template = e.new ? H.approverAccount : H.approverAccountNone;
        vars.name = person(e.new, ctx);
      } else if (typeof e.new !== 'string' || !e.new) template = H.approverInherit;
      else if (e.new === NO_APPROVER) template = H.approverNone;
      else {
        template = H.approverPerson;
        vars.name = person(e.new, ctx);
      }
      break;
    // M4 (16.3 "Project history").
    case 'field_added': {
      template = H.fieldAdded;
      vars.field = str(e.meta?.fieldName) ?? str(e.new) ?? H.aField;
      const type = str(e.meta?.fieldType) as FieldType | null;
      vars.type = type ? (IES.p13.fieldTypes[type] ?? type) : (str(e.meta?.typeLabel) ?? '');
      break;
    }
    case 'field_renamed':
      template = H.fieldRenamed;
      vars.old = str(e.old) ?? H.aField;
      vars.new = str(e.new) ?? H.aField;
      bold = new Set(['actor', 'new']);
      break;
    case 'field_deleted':
      template = H.fieldDeleted;
      vars.field = str(e.meta?.fieldName) ?? str(e.old) ?? H.aField;
      break;
    case 'field_option_added':
    case 'field_option_deleted':
      template = e.type === 'field_option_added' ? H.optionAdded : H.optionDeleted;
      vars.option = str(e.new) ?? str(e.old) ?? '';
      vars.field = str(e.meta?.fieldName) ?? H.aField;
      break;
    case 'field_option_renamed':
      template = H.optionRenamed;
      vars.old = str(e.old) ?? '';
      vars.new = str(e.new) ?? '';
      vars.field = str(e.meta?.fieldName) ?? H.aField;
      break;
    case 'rule_added':
    case 'rule_changed':
    case 'rule_enabled':
    case 'rule_disabled':
    case 'rule_deleted':
      template = {
        rule_added: H.ruleAdded,
        rule_changed: H.ruleChanged,
        rule_enabled: H.ruleEnabled,
        rule_disabled: H.ruleDisabled,
        rule_deleted: H.ruleDeleted,
      }[e.type];
      vars.rule = str(e.meta?.ruleName) ?? H.aRule;
      break;
    case 'rule_paused': {
      template = H.rulePaused;
      vars.rule = str(e.meta?.ruleName) ?? H.aRule;
      const code = str(e.meta?.code);
      vars.reason = code
        ? (pausedReason({ code: code as never, label: str(e.meta?.label) }) ?? '')
        : '';
      break;
    }
    case 'tasks_imported':
      template = H.imported;
      vars.n = Number(e.meta?.count ?? e.new ?? 0);
      vars.file = str(e.meta?.fileName) ?? H.aFile;
      break;
    case 'project_from_template':
      template = H.fromTemplate;
      vars.template = str(e.meta?.templateName) ?? str(e.new) ?? H.aTemplate;
      break;
    default:
      return null;
  }
  // "You" as the person: French and German change the verb (see viewer-verbs).
  if (e.actorId && e.actorId === ctx.viewerId)
    template = viewerVerbTemplate(template, historyStrings.youVerbs);
  const parts = build(template, vars, bold);
  return { key: e.id, actorId: e.actorId, parts, text: fmt(template, vars) };
}

export function projectHistorySentences(
  events: readonly ProjectEventLike[],
  ctx: Ctx,
  filter: ProjectHistoryFilter = 'people',
): ProjectSentence[] {
  return events
    .filter((e) => matchesProjectFilter(e.type, filter))
    .map((e) => projectHistorySentence(e, ctx))
    .filter((s): s is ProjectSentence => s !== null);
}
