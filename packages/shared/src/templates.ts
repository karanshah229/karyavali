/**
 * Project templates (M4, A6; ux-spec 12B.15–12B.17, E80, A86, A87, A95).
 *
 * A template is a project's **structure**: statuses, tags, fields, rules,
 * the default completion mode, icon and colour, and optional starter tasks
 * (title, notes, priority, tags, field values, checklist unchecked, subtasks
 * up to 3 levels). Never people, dates, repeats, comments, History,
 * attachments, relations, Linked tasks or the key.
 *
 * - Built-ins (`BUILT_IN_TEMPLATES`) are constants here, not editable, no rules.
 * - Saved templates: `people/{pid}/templates/{templateId}` (`TemplateDoc`),
 *   private to the person who saved them (Owner of the project saved), up to
 *   20, name 1–40 unique among yours, up to 50 starter tasks (notes ≤ 2,000).
 *   Saving again under the same name replaces it.
 * - A saved rule that named a person has that person removed and starts
 *   paused (`needs_person`) in projects made from it; no Inbox row.
 *
 * Using a template creates a normal project (`planProjectFromTemplate`):
 * the project + owner member doc (batch 1), then rule docs and starter tasks
 * (`origin: 'template'`, never start rules; batch 2, after batch 1 so the
 * rules see the owner). Works offline; the `createProjectFromTemplate`
 * callable does the same online in one step. Column, tag, field and option
 * ids are kept from the template (they are per-project ids), so rules stay
 * pointed at the right things.
 */
import { buildNewProject, serverTimeOr, type ServerTimeMarker } from './contracts';
import { keysBetween } from './ordering';
import { computeResponsibleIds } from './task';
import { stripRulePeople, validateRule, type RuleDoc } from './automation';
import { isValidFieldValue, liveFieldDefs } from './fields';
import { sortColumns, validateColumns, LIMITS } from './validation';
import type {
  Column,
  CompletionMode,
  FieldDef,
  FieldType,
  FieldValue,
  Member,
  PersonId,
  Priority,
  Project,
  Task,
} from './types';
import { ContractError } from './validation';
import { BUILT_IN_TEMPLATE_TEXT } from './builtInText';
import type { Locale } from './locale';

export const TEMPLATE_LIMITS = {
  maxTemplates: 20,
  name: 40,
  /** Starter tasks counted at every level. */
  maxStarterTasks: 50,
  /** Starter-task notes in a template (keeps the doc under 1 MiB, A87). */
  starterNotes: 2_000,
  /** Subtask levels under a starter task (top level = 1). */
  maxDepth: 3,
} as const;

export interface TemplateColumn {
  id: string;
  name: string;
  category: Column['category'];
}

export interface TemplateTag {
  id: string;
  name: string;
  color: string;
}

export interface TemplateField {
  id: string;
  name: string;
  type: FieldType;
  options: { id: string; name: string }[];
}

/** A rule as stored in a template (no person ids; `needsPerson` → starts paused). */
export interface TemplateRule {
  name: string;
  enabled: boolean;
  trigger: RuleDoc['trigger'];
  conditions: RuleDoc['conditions'];
  actions: RuleDoc['actions'];
  needsPerson: boolean;
}

export interface StarterTask {
  title: string;
  description: string;
  priority: Priority | null;
  /** Template tag ids. */
  tagIds: string[];
  /** Template field id -> value. */
  fields: Record<string, FieldValue>;
  /** Checklist item texts (created unchecked). */
  checklist: string[];
  subtasks: StarterTask[];
}

/** people/{pid}/templates/{templateId} (E80). */
export interface TemplateDoc<TS = unknown> {
  name: string;
  /** Project icon (avatar) and colour. */
  icon: string | null;
  color: string | null;
  columns: TemplateColumn[];
  tags: TemplateTag[];
  fieldDefs: TemplateField[];
  rules: TemplateRule[];
  defaultCompletionMode: CompletionMode;
  starterTasks: StarterTask[];
  createdAt: TS;
  updatedAt: TS;
}

/** A built-in template: a TemplateDoc plus its key and subtitle. */
export interface BuiltInTemplate extends Omit<TemplateDoc<null>, 'createdAt' | 'updatedAt'> {
  key: 'home' | 'trip' | 'event' | 'software';
  subtitle: string;
}

const starter = (title: string, checklist: string[] = []): StarterTask => ({
  title,
  description: '',
  priority: null,
  tagIds: [],
  fields: {},
  checklist,
  subtasks: [],
});

const cols = (...c: [string, string, Column['category']][]): TemplateColumn[] =>
  c.map(([id, name, category]) => ({ id, name, category }));

const tags = (...t: [string, string, string][]): TemplateTag[] =>
  t.map(([id, name, color]) => ({ id, name, color }));

/**
 * The four built-ins (12B.15), in J22 order, in English. Read them through `builtInTemplates(locale)`
 * / `builtInTemplate(key, locale)` to get the reader's language (D16: app text until a project is
 * made from one; that project's Statuses, tags, fields and tasks are then data).
 */
export const BUILT_IN_TEMPLATES: readonly BuiltInTemplate[] = [
  {
    key: 'home',
    name: 'Home',
    subtitle: 'Errands, repairs and bills',
    icon: '🏠',
    color: 'green',
    columns: cols(
      ['todo', 'To do', 'open'],
      ['doing', 'In progress', 'in_progress'],
      ['done', 'Done', 'done'],
    ),
    tags: tags(
      ['groceries', 'Groceries', 'green'],
      ['repairs', 'Repairs', 'orange'],
      ['bills', 'Bills', 'red'],
      ['cleaning', 'Cleaning', 'blue'],
    ),
    fieldDefs: [],
    rules: [],
    defaultCompletionMode: 'any',
    starterTasks: [],
  },
  {
    key: 'trip',
    name: 'Trip',
    subtitle: 'Travel, stays and bookings',
    icon: '✈️',
    color: 'blue',
    columns: cols(
      ['ideas', 'Ideas', 'open'],
      ['planning', 'Planning', 'in_progress'],
      ['booked', 'Booked', 'done'],
    ),
    tags: tags(
      ['travel', 'Travel', 'blue'],
      ['stay', 'Stay', 'purple'],
      ['food', 'Food', 'orange'],
      ['documents', 'Documents', 'gray'],
    ),
    fieldDefs: [
      { id: 'cost', name: 'Cost', type: 'number', options: [] },
      { id: 'booking_ref', name: 'Booking reference', type: 'text', options: [] },
    ],
    rules: [],
    defaultCompletionMode: 'any',
    starterTasks: [
      starter('Book travel'),
      starter('Book a place to stay'),
      starter('Check passports and visas'),
      starter('Make a packing list', ['Chargers', 'Medicines', 'Documents']),
      starter('Plan the first day'),
    ],
  },
  {
    key: 'event',
    name: 'Event',
    subtitle: 'Weddings, parties and get-togethers',
    icon: '🎉',
    color: 'pink',
    columns: cols(
      ['todo', 'To do', 'open'],
      ['in_progress', 'In progress', 'in_progress'],
      ['waiting', 'Waiting on others', 'in_progress'],
      ['done', 'Done', 'done'],
    ),
    tags: tags(
      ['venue', 'Venue', 'purple'],
      ['food', 'Food', 'orange'],
      ['guests', 'Guests', 'teal'],
      ['decor', 'Decor', 'pink'],
    ),
    fieldDefs: [
      { id: 'budget', name: 'Budget', type: 'number', options: [] },
      { id: 'vendor', name: 'Vendor', type: 'text', options: [] },
      { id: 'paid', name: 'Paid', type: 'yesno', options: [] },
    ],
    rules: [],
    defaultCompletionMode: 'any',
    starterTasks: [
      starter('Fix the date'),
      starter('Book the venue'),
      starter('Make the guest list'),
      starter('Send invitations'),
      starter('Order food'),
    ],
  },
  {
    key: 'software',
    name: 'Software project',
    subtitle: 'Build and ship an app or website',
    icon: '💻',
    color: 'purple',
    columns: cols(
      ['todo', 'To do', 'open'],
      ['in_progress', 'In progress', 'in_progress'],
      ['review', 'Review', 'in_progress'],
      ['done', 'Done', 'done'],
    ),
    tags: tags(['bug', 'Bug', 'red'], ['feature', 'Feature', 'blue'], ['chore', 'Chore', 'gray']),
    fieldDefs: [
      {
        id: 'platform',
        name: 'Platform',
        type: 'select',
        options: [
          { id: 'android', name: 'Android' },
          { id: 'ios', name: 'iOS' },
          { id: 'web', name: 'Web' },
        ],
      },
    ],
    rules: [],
    defaultCompletionMode: 'any',
    starterTasks: [],
  },
];

function localizeStarter(s: StarterTask, tr: (v: string) => string): StarterTask {
  return {
    ...s,
    title: tr(s.title),
    checklist: s.checklist.map(tr),
    subtasks: s.subtasks.map((c) => localizeStarter(c, tr)),
  };
}

/** A built-in with its text in `locale` (English where no translation exists). Ids never change. */
export function localizeBuiltInTemplate(
  t: BuiltInTemplate,
  locale: Locale = 'en',
): BuiltInTemplate {
  if (locale === 'en') return t;
  const dict = BUILT_IN_TEMPLATE_TEXT[locale];
  const tr = (v: string) => dict[v] ?? v;
  return {
    ...t,
    name: tr(t.name),
    subtitle: tr(t.subtitle),
    columns: t.columns.map((c) => ({ ...c, name: tr(c.name) })),
    tags: t.tags.map((g) => ({ ...g, name: tr(g.name) })),
    fieldDefs: t.fieldDefs.map((f) => ({
      ...f,
      name: tr(f.name),
      options: f.options.map((o) => ({ ...o, name: tr(o.name) })),
    })),
    starterTasks: t.starterTasks.map((s) => localizeStarter(s, tr)),
  };
}

/** The built-ins in `locale`, in J22 order. */
export function builtInTemplates(locale: Locale = 'en'): BuiltInTemplate[] {
  return BUILT_IN_TEMPLATES.map((t) => localizeBuiltInTemplate(t, locale));
}

/** A built-in by key in `locale` (the creator's language when making a project), or null. */
export function builtInTemplate(key: string, locale: Locale = 'en'): BuiltInTemplate | null {
  const t = BUILT_IN_TEMPLATES.find((b) => b.key === key);
  return t ? localizeBuiltInTemplate(t, locale) : null;
}

/** Starter tasks at every level. */
export function countStarterTasks(tasks: readonly StarterTask[]): number {
  return tasks.reduce((n, t) => n + 1 + countStarterTasks(t.subtasks ?? []), 0);
}

const fold = (s: string): string => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/**
 * Template name (J24, J22 rename): 1–40, unique among yours ignoring case.
 * `taken` is not an error when saving (it asks "Replace?"), but is for rename.
 */
export function validateTemplateName(
  name: unknown,
  existing: readonly { id: string; name: string }[] = [],
  exceptId?: string,
): 'required' | 'too_long' | 'taken' | null {
  if (typeof name !== 'string' || !name.trim()) return 'required';
  if (name.trim().length > TEMPLATE_LIMITS.name) return 'too_long';
  if (existing.some((t) => t.id !== exceptId && fold(t.name) === fold(name))) return 'taken';
  return null;
}

/** The saved template with this name (J24 "Replace {name}?"), or null. */
export function templateWithName<T extends { id: string; name: string }>(
  existing: readonly T[],
  name: string,
): T | null {
  return existing.find((t) => fold(t.name) === fold(name)) ?? null;
}

/** J23 / J2 footnote counts. */
export function templateSummary(
  t: Pick<TemplateDoc, 'columns' | 'tags' | 'fieldDefs' | 'rules' | 'starterTasks'>,
) {
  return {
    statusNames: t.columns.map((c) => c.name),
    tags: t.tags.length,
    fields: t.fieldDefs.length,
    rules: t.rules.length,
    starterTasks: countStarterTasks(t.starterTasks),
  };
}

// ---------------------------------------------------------------- save as template

/** A task of the project, for "Open tasks as starter tasks" (J24). */
export interface ProjectTaskForTemplate {
  id: string;
  title: string;
  description?: string | null;
  priority?: Priority | null;
  tagIds?: readonly string[] | null;
  fields?: Record<string, unknown> | null;
  checklist?: readonly { text: string }[] | null;
  parentId?: string | null;
  statusCategory?: string;
  kind?: string;
  archived?: boolean;
  deletedAt?: unknown;
  order?: string;
}

/**
 * J24 "Save": the template doc for a project (Owner only). With
 * `includeOpenTasks`, open top-level tasks (not Done, not archived, deleted
 * or Linked) become starter tasks with their open subtasks, up to 3 levels
 * and 50 tasks in all ("Only the first 50 are saved").
 */
export function buildTemplateFromProject<TS = ServerTimeMarker>(
  input: {
    name: string;
    project: Pick<
      Project<unknown>,
      'columns' | 'tags' | 'defaultCompletionMode' | 'color' | 'avatar'
    > & {
      fieldDefs?: Record<string, FieldDef<unknown>> | null;
    };
    rules: readonly Pick<
      RuleDoc,
      'name' | 'enabled' | 'order' | 'trigger' | 'conditions' | 'actions'
    >[];
    tasks?: readonly ProjectTaskForTemplate[];
    includeOpenTasks: boolean;
  },
  now?: TS,
): TemplateDoc<TS> {
  const name = input.name.trim();
  if (!name) throw new ContractError('required', 'name');
  if (name.length > TEMPLATE_LIMITS.name) throw new ContractError('too_long', 'name');
  const t = serverTimeOr(now);
  const fields = liveFieldDefs(input.project.fieldDefs);
  const fieldIds = new Set(fields.map(([id]) => id));
  const tagIds = new Set(Object.keys(input.project.tags ?? {}));
  const rules = [...input.rules]
    .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0))
    .map((r) => {
      const { rule, strippedPerson } = stripRulePeople(r);
      return {
        name: r.name,
        enabled: r.enabled,
        trigger: r.trigger,
        conditions: rule.conditions,
        actions: rule.actions,
        needsPerson: strippedPerson,
      } satisfies TemplateRule;
    })
    // A rule that already points at something gone (a paused rule) isn't saved: only the
    // removed person may be missing (it starts paused, "choose a person for it").
    .filter(
      (r) =>
        validateRule(
          { name: r.name, trigger: r.trigger, conditions: r.conditions, actions: r.actions },
          {
            columns: input.project.columns,
            tags: input.project.tags ?? {},
            fieldDefs: input.project.fieldDefs ?? null,
            memberIds: [],
          },
        ).filter((e) => e.code !== 'choose_person').length === 0,
    );

  const starterTasks: StarterTask[] = [];
  if (input.includeOpenTasks && input.tasks) {
    const live = input.tasks.filter(
      (x) =>
        x.kind !== 'mirror' &&
        x.archived !== true &&
        x.deletedAt == null &&
        x.statusCategory !== 'done',
    );
    const byParent = new Map<string | null, ProjectTaskForTemplate[]>();
    for (const x of live) {
      const p = x.parentId ?? null;
      byParent.set(p, [...(byParent.get(p) ?? []), x]);
    }
    for (const list of byParent.values())
      list.sort((a, b) => ((a.order ?? '') < (b.order ?? '') ? -1 : 1));
    let budget: number = TEMPLATE_LIMITS.maxStarterTasks;
    const make = (x: ProjectTaskForTemplate, depth: number): StarterTask | null => {
      if (budget <= 0) return null;
      budget -= 1;
      const values: Record<string, FieldValue> = {};
      for (const [id, v] of Object.entries(x.fields ?? {})) {
        const def = input.project.fieldDefs?.[id];
        if (fieldIds.has(id) && def && isValidFieldValue(def, v)) values[id] = v;
      }
      const subs: StarterTask[] = [];
      if (depth < TEMPLATE_LIMITS.maxDepth)
        for (const c of byParent.get(x.id) ?? []) {
          const s = make(c, depth + 1);
          if (s) subs.push(s);
        }
      return {
        title: x.title,
        description: (x.description ?? '').slice(0, TEMPLATE_LIMITS.starterNotes),
        priority: x.priority ?? null,
        tagIds: (x.tagIds ?? []).filter((id) => tagIds.has(id)),
        fields: values,
        checklist: (x.checklist ?? []).map((c) => c.text).filter(Boolean),
        subtasks: subs,
      };
    };
    for (const x of byParent.get(null) ?? []) {
      const s = make(x, 1);
      if (s) starterTasks.push(s);
    }
  }

  return {
    name,
    icon: input.project.avatar ?? null,
    color: input.project.color ?? null,
    columns: sortColumns(input.project.columns).map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
    })),
    tags: Object.entries(input.project.tags ?? {}).map(([id, tg]) => ({
      id,
      name: tg.name,
      color: tg.color,
    })),
    fieldDefs: fields.map(([id, d]) => ({
      id,
      name: d.name,
      type: d.type,
      options: d.type === 'select' ? d.options.map((o) => ({ id: o.id, name: o.name })) : [],
    })),
    rules,
    defaultCompletionMode: input.project.defaultCompletionMode === 'all' ? 'all' : 'any',
    starterTasks,
    createdAt: t,
    updatedAt: t,
  };
}

/** Open top-level tasks that "Open tasks as starter tasks ({n})" counts. */
export function openTopLevelCount(tasks: readonly ProjectTaskForTemplate[]): number {
  return tasks.filter(
    (x) =>
      !x.parentId &&
      x.kind !== 'mirror' &&
      x.archived !== true &&
      x.deletedAt == null &&
      x.statusCategory !== 'done',
  ).length;
}

// ---------------------------------------------------------------- use a template

export interface ProjectFromTemplateInput {
  template: Pick<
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
  /** New project id (client-generated). */
  projectId: string;
  name: string;
  key: string;
  ownerId: PersonId;
  description?: string | null;
  /** Overrides when the person already changed them in J2. */
  color?: string | null;
  icon?: string | null;
  includeStarterTasks: boolean;
  keysInUse?: readonly string[];
  /** Id factory for tasks, rules and checklist items (client: Firestore auto ids). */
  newId: () => string;
}

export interface ProjectFromTemplateDocs<TS> {
  /** Batch 1. */
  project: Project<TS>;
  ownerMember: Member<TS>;
  /** Batch 2 (after batch 1). */
  rules: { id: string; doc: RuleDoc<TS> }[];
  tasks: { id: string; doc: Task<TS> }[];
}

/**
 * J2 "Create" with a template: the docs to write. Starter tasks go in the
 * first Not started status with `origin: 'template'` and `templateName`
 * (History "created this from the template {template}"); numbers come on
 * sync as usual. Template rules that named a person start paused
 * (`needs_person`).
 */
export function planProjectFromTemplate<TS = ServerTimeMarker>(
  input: ProjectFromTemplateInput,
  now?: TS,
): ProjectFromTemplateDocs<TS> {
  const t = serverTimeOr(now);
  const tpl = input.template;
  const orders = keysBetween(null, null, Math.max(tpl.columns.length, 1));
  const columns: Column[] = tpl.columns.map((c, i) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    order: orders[i] as string,
  }));
  if (validateColumns(columns) !== null) throw new ContractError('invalid', 'columns');
  const base = buildNewProject<TS>(
    {
      name: input.name,
      key: input.key,
      ownerId: input.ownerId,
      description: input.description ?? null,
      color: input.color !== undefined ? input.color : tpl.color,
      avatar: input.icon !== undefined ? input.icon : tpl.icon,
      defaultCompletionMode: tpl.defaultCompletionMode,
      ...(input.keysInUse ? { keysInUse: input.keysInUse } : {}),
    },
    t,
  );
  const fieldOrders = keysBetween(null, null, Math.max(tpl.fieldDefs.length, 1));
  const fieldDefs: Record<string, FieldDef<TS>> = {};
  tpl.fieldDefs.slice(0, 10).forEach((f, i) => {
    fieldDefs[f.id] = {
      name: f.name,
      type: f.type,
      options: f.type === 'select' ? f.options.map((o) => ({ id: o.id, name: o.name })) : [],
      order: fieldOrders[i] as string,
      createdAt: t,
      deletedAt: null,
    };
  });
  const project: Project<TS> = {
    ...base.project,
    columns,
    tags: Object.fromEntries(
      tpl.tags.slice(0, LIMITS.maxTags).map((tg) => [tg.id, { name: tg.name, color: tg.color }]),
    ),
    ...(Object.keys(fieldDefs).length ? { fieldDefs } : {}),
  };

  const ruleOrders = keysBetween(null, null, Math.max(tpl.rules.length, 1));
  const rules = tpl.rules.slice(0, 10).map((r, i) => {
    const { rule, strippedPerson } = stripRulePeople(r);
    const needs = r.needsPerson || strippedPerson;
    const doc: RuleDoc<TS> = {
      name: r.name,
      enabled: r.enabled,
      order: ruleOrders[i] as string,
      trigger: r.trigger,
      conditions: rule.conditions,
      actions: rule.actions,
      state: needs ? 'paused' : 'active',
      pausedReason: needs ? { code: 'needs_person', label: null } : null,
      createdAt: t,
      updatedAt: t,
      lastModifiedBy: input.ownerId,
    };
    return { id: input.newId(), doc };
  });

  const tasks: { id: string; doc: Task<TS> }[] = [];
  if (input.includeStarterTasks) {
    const open = sortColumns(columns).find((c) => c.category === 'open') as Column;
    let budget: number = TEMPLATE_LIMITS.maxStarterTasks;
    const add = (
      list: readonly StarterTask[],
      parent: { id: string; ancestorIds: string[] } | null,
      depth: number,
    ) => {
      const keys = keysBetween(null, null, Math.max(list.length, 1));
      list.forEach((s, i) => {
        if (budget <= 0 || depth > TEMPLATE_LIMITS.maxDepth) return;
        budget -= 1;
        const id = input.newId();
        const values: Record<string, FieldValue> = {};
        for (const [fid, v] of Object.entries(s.fields ?? {}))
          if (fieldDefs[fid] && isValidFieldValue(fieldDefs[fid], v)) values[fid] = v;
        const doc: Task<TS> = {
          kind: 'task',
          title: s.title.slice(0, LIMITS.taskTitle),
          description: (s.description ?? '').slice(0, TEMPLATE_LIMITS.starterNotes),
          columnId: open.id,
          statusCategory: open.category,
          order: keys[i] as string,
          priority: s.priority ?? null,
          tagIds: (s.tagIds ?? []).filter((tid) => tid in project.tags),
          assigneeIds: [],
          responsibleIds: computeResponsibleIds([], input.ownerId),
          completion: { mode: project.defaultCompletionMode, doneBy: {} },
          creatorId: input.ownerId,
          startAt: null,
          startHasTime: false,
          startDate: null,
          dueAt: null,
          dueHasTime: false,
          dueDate: null,
          parentId: parent ? parent.id : null,
          ancestorIds: parent ? [...parent.ancestorIds, parent.id] : [],
          checklist: (s.checklist ?? []).slice(0, LIMITS.maxChecklistItems).map((text) => ({
            id: input.newId(),
            text: text.slice(0, LIMITS.checklistText),
            done: false,
          })),
          ...(Object.keys(values).length ? { fields: values } : {}),
          archived: false,
          deletedAt: null,
          origin: 'template',
          templateName: tpl.name,
          createdAt: t,
          updatedAt: t,
          lastModifiedBy: input.ownerId,
        };
        tasks.push({ id, doc });
        add(
          s.subtasks ?? [],
          { id, ancestorIds: parent ? [...parent.ancestorIds, parent.id] : [] },
          depth + 1,
        );
      });
    };
    add(tpl.starterTasks, null, 1);
  }
  return { project, ownerMember: base.ownerMember, rules, tasks };
}

/** Request of the `createProjectFromTemplate` callable (online path; same result as the batches). */
export interface CreateProjectFromTemplateRequest {
  /** Built-in key (`home`, `trip`, `event`, `software`) or a saved template id. */
  templateKey?: string | null;
  templateId?: string | null;
  projectId: string;
  name: string;
  key: string;
  description?: string | null;
  color?: string | null;
  icon?: string | null;
  includeStarterTasks: boolean;
  /**
   * The creator's language for a built-in (D16): its Statuses, tags, fields and starter tasks are
   * written in it. Missing or unknown → the creator's `people.locale`, else English.
   */
  locale?: string | null;
}

export interface CreateProjectFromTemplateResult {
  projectId: string;
  rules: number;
  tasks: number;
  pausedRules: number;
}

/** Request of the `saveProjectAsTemplate` callable (Owner only). */
export interface SaveAsTemplateRequest {
  projectId: string;
  name: string;
  includeOpenTasks: boolean;
  /** Replace the saved template with the same name (after the J24 alert). */
  replace?: boolean;
}

export interface SaveAsTemplateResult {
  templateId: string;
  replaced: boolean;
  starterTasks: number;
  rules: number;
}

export const TEMPLATE_ERROR_CODES = [
  'not_owner',
  'name_taken',
  'limit',
  'not_found',
  'invalid',
] as const;
export type TemplateErrorCode = (typeof TEMPLATE_ERROR_CODES)[number];

/** Saved templates query (J22 "YOUR TEMPLATES", newest first). */
export const TEMPLATE_QUERIES = {
  mine: { collection: 'people/{pid}/templates', where: [], orderBy: [['createdAt', 'desc']] },
} as const;
