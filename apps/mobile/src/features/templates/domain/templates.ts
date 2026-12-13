import {
  builtInTemplates,
  countStarterTasks,
  templateSummary,
  type BuiltInTemplate,
  type StarterTask,
  type TemplateDoc,
} from '@karyavali/shared';

import { fmt, getLocale, plural } from '@/i18n';

import { TS } from '../strings';

/** The parts of a template J2, J22 and J23 show and Create uses (built-in or saved). */
export type TemplateContent = Pick<
  TemplateDoc,
  | 'name'
  | 'icon'
  | 'color'
  | 'columns'
  | 'tags'
  | 'fieldDefs'
  | 'rules'
  | 'defaultCompletionMode'
  | 'starterTasks'
>;

/** A template in J22: a built-in (by key) or one of mine (by doc id). */
export type TemplateEntry =
  | { kind: 'builtin'; id: BuiltInTemplate['key']; subtitle: string; template: TemplateContent }
  | {
      kind: 'saved';
      id: string;
      subtitle: string;
      template: TemplateContent;
      createdAtMs: number | null;
    };

/** The template chosen in J2 (J23 "Use template"). */
export type ChosenTemplate = {
  entry: TemplateEntry;
  includeStarterTasks: boolean;
};

const count = (n: number, one: string, other: string) => plural(n, { one, other });

/** "{n} statuses · {n} tasks" (J22 saved template subtitle). */
export function savedTemplateSubtitle(t: Pick<TemplateContent, 'columns' | 'starterTasks'>) {
  return fmt(TS.j22.savedSubtitle, {
    statuses: count(t.columns.length, TS.j22.status, TS.j22.statuses),
    tasks: count(countStarterTasks(t.starterTasks), TS.j22.task, TS.j22.tasks),
  });
}

/**
 * The built-ins in the app language (D16: app text until a project is made from one; Create then
 * writes their Statuses, tags, fields and starter tasks in this language).
 */
export function builtInEntries(): TemplateEntry[] {
  return builtInTemplates(getLocale()).map((t) => ({
    kind: 'builtin' as const,
    id: t.key,
    subtitle: t.subtitle,
    template: t,
  }));
}

/** "a, b and c" */
export function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} ${TS.j2.and} ${items[items.length - 1]}`;
}

/**
 * J2 footnote with a template: "Starts with To do, In progress and Done, 4 tags, 2 fields and 5
 * starter tasks." Parts at zero are left out; starter tasks only when they will be added.
 */
export function templateFootnote(t: TemplateContent, includeStarterTasks: boolean): string {
  const s = templateSummary(t);
  const parts: string[] = [];
  if (s.statusNames.length) parts.push(andList(s.statusNames));
  if (s.tags) parts.push(count(s.tags, TS.j2.tag, TS.j2.tags));
  if (s.fields) parts.push(count(s.fields, TS.j2.field, TS.j2.fields));
  if (includeStarterTasks && s.starterTasks)
    parts.push(count(s.starterTasks, TS.j2.starterTask, TS.j2.starterTasks));
  return fmt(TS.j2.startsWith, { parts: andList(parts) });
}

/** What J2 shows for icon, colour and name. `touched` = the person already changed it. */
export type J2Look = {
  name: string;
  color: string;
  colorTouched: boolean;
  avatar: string | null;
  avatarTouched: boolean;
};

/**
 * Choosing a template in J2 (12B.16): the name is filled with the template name only if still
 * empty; icon and colour become the template's unless the person already changed them.
 */
export function applyTemplateLook(
  look: J2Look,
  t: Pick<TemplateContent, 'name' | 'icon' | 'color'>,
) {
  return {
    name: look.name.trim() ? look.name : t.name.slice(0, 40),
    color: look.colorTouched || !t.color ? look.color : t.color,
    avatar: look.avatarTouched ? look.avatar : (t.icon ?? look.avatar),
  };
}

/** J23 starter task subtitle: "{n} subtasks" and checklist "0 of 3". */
export function starterTaskDetail(s: StarterTask): string | null {
  const parts: string[] = [];
  const subs = countStarterTasks(s.subtasks ?? []);
  if (subs) parts.push(count(subs, TS.j23.subtask, TS.j23.subtasks));
  if (s.checklist?.length) parts.push(fmt(TS.j23.checklist, { done: 0, n: s.checklist.length }));
  return parts.length ? parts.join(' · ') : null;
}

/** J24 "INCLUDES" lines; lines at zero are left out. */
export function includesLines(input: {
  statusNames: readonly string[];
  tags: number;
  fields: number;
  rules: number;
}): string[] {
  const out: string[] = [];
  if (input.statusNames.length)
    out.push(fmt(TS.j24.statuses, { list: input.statusNames.join(', ') }));
  if (input.tags) out.push(count(input.tags, TS.j24.tag, TS.j24.tags));
  if (input.fields) out.push(count(input.fields, TS.j24.field, TS.j24.fields));
  if (input.rules) out.push(count(input.rules, TS.j24.rule, TS.j24.rules));
  return out;
}

/** J24 switch subtitle, with "Only the first 50 are saved." over 50 open top-level tasks. */
export function openTasksDetail(openCount: number): string {
  return openCount > 50 ? `${TS.j24.openTasksDetail} ${TS.j24.firstFifty}` : TS.j24.openTasksDetail;
}
