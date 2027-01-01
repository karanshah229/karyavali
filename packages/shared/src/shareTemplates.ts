/**
 * WhatsApp message templates (F-4d ix a, decision D11; ux-spec 12.6.1; data-model "WhatsApp templates").
 *
 * Personal: templates live at `people/{pid}/shareTemplates/{id}` and where each one is used at
 * `people/{pid}/shareTemplateUses/{key}`. Three built-in templates exist only in code; they
 * cannot be edited, only copied. Which template a share uses: task > status > project > global
 * > the first built-in. A body is plain text with `{variable}` fields; `{{` and `}}` write a
 * literal brace.
 */
import { serverTimeOr, type ServerTimeMarker } from './contracts';
import { ContractError } from './validation';
import { BUILTIN_SHARE_TEMPLATE_TEXT } from './builtInText';
import type { Locale } from './locale';

export const SHARE_TEMPLATE_LIMITS = {
  /** Own templates per person (built-ins not counted). */
  count: 20,
  name: 40,
  /** WhatsApp's prefilled text works best under ~1,000 characters. */
  body: 1000,
  /** Where a template is used (global + projects + statuses + tasks). */
  uses: 500,
  id: 200,
} as const;

/** Fields a body may use, in the order the variable picker shows them. */
export const SHARE_TEMPLATE_VARIABLES = [
  'name',
  'title',
  'id',
  'status',
  'project',
  'due',
  'priority',
  'assignees',
  'checklist',
  'subtasks',
  'blockedBy',
  'notes',
  'link',
] as const;
export type ShareTemplateVariable = (typeof SHARE_TEMPLATE_VARIABLES)[number];
export type ShareTemplateValues = Partial<Record<ShareTemplateVariable, string | null>>;

export const BUILTIN_SHARE_TEMPLATE_IDS = [
  'builtin_detailed',
  'builtin_short',
  'builtin_reminder',
] as const;
export type BuiltinShareTemplateId = (typeof BUILTIN_SHARE_TEMPLATE_IDS)[number];

export interface BuiltinShareTemplate {
  id: BuiltinShareTemplateId;
  name: string;
  body: string;
}

/** The three built-ins. The first one is used when nothing is set. */
export const BUILTIN_SHARE_TEMPLATES: readonly BuiltinShareTemplate[] = [
  {
    id: 'builtin_detailed',
    name: 'Detailed',
    body: [
      'Hi {name},',
      '',
      '*{title}*  ({id})',
      'Project: {project}',
      'Due: {due}  ·  Priority: {priority}',
      'Status: {status}',
      'Checklist: {checklist}',
      'Subtasks: {subtasks}',
      'Blocked by: {blockedBy}',
      'Also assigned: {assignees}',
      '',
      '"{notes}"',
      '',
      '{link}',
    ].join('\n'),
  },
  {
    id: 'builtin_short',
    name: 'Short',
    body: ['*{title}*  ({id})', '{link}'].join('\n'),
  },
  {
    id: 'builtin_reminder',
    name: 'Reminder',
    body: [
      'Hi {name},',
      '',
      'Just a reminder about *{title}*  ({id}).',
      'Due: {due}',
      'Checklist: {checklist}',
      'Subtasks: {subtasks}',
      '',
      '{link}',
    ].join('\n'),
  },
];

export const DEFAULT_SHARE_TEMPLATE_ID: BuiltinShareTemplateId = 'builtin_detailed';

export function isBuiltinShareTemplateId(id: string): id is BuiltinShareTemplateId {
  return (BUILTIN_SHARE_TEMPLATE_IDS as readonly string[]).includes(id);
}

/**
 * The built-ins in `locale` (D16: app text, shown and sent in the reader's language; the
 * `{variables}` are the same in every language). `BUILTIN_SHARE_TEMPLATES` is English.
 */
export function builtinShareTemplates(locale: Locale = 'en'): BuiltinShareTemplate[] {
  if (locale === 'en') return [...BUILTIN_SHARE_TEMPLATES];
  const text = BUILTIN_SHARE_TEMPLATE_TEXT[locale];
  return BUILTIN_SHARE_TEMPLATES.map((t) => ({ ...t, ...text[t.id] }));
}

export function builtinShareTemplate(
  id: string,
  locale: Locale = 'en',
): BuiltinShareTemplate | null {
  return builtinShareTemplates(locale).find((t) => t.id === id) ?? null;
}

// ---------- rendering ----------

const EMPTY = '\u0000';
const TOKEN = /\{\{|\}\}|\{([A-Za-z]+)\}/g;
const EMPTY_WRAPPED = new RegExp(`\\s*\\(${EMPTY}\\)|\\s*\\[${EMPTY}\\]|"${EMPTY}"`, 'g');

function isVariable(name: string): name is ShareTemplateVariable {
  return (SHARE_TEMPLATE_VARIABLES as readonly string[]).includes(name);
}

/**
 * Fills a body. Rules:
 * - `{variable}` is replaced by its value, once (a value that contains `{title}` stays as text).
 * - A line whose variables are all empty is left out (so "Due: {due}" disappears without a due
 *   date). In a line split by " · ", each part follows the same rule ("Due: {due}  ·  Priority:
 *   {priority}" keeps only the part with a value). Empty brackets or quotes left by an empty
 *   variable, as in "({id})", are removed.
 * - Unknown names such as `{foo}` stay as written; `{{` and `}}` give `{` and `}`.
 * - Runs of blank lines become one; leading and trailing blank lines are trimmed.
 */
export function renderShareTemplate(body: string, values: ShareTemplateValues): string {
  const out: string[] = [];
  for (const line of body.replace(/\r\n?/g, '\n').split('\n')) {
    const sep = /\s+·\s+/.exec(line)?.[0];
    const parts = (sep ? line.split(/\s+·\s+/) : [line])
      .map(fillPart)
      .filter((p): p is string => p !== null);
    if (parts.length === 0) continue;
    out.push(parts.join(sep ?? '').replace(/[ \t]+$/, ''));
  }
  const lines: string[] = [];
  for (const l of out) {
    if (l.trim() === '' && (lines.length === 0 || lines[lines.length - 1]?.trim() === '')) continue;
    lines.push(l);
  }
  while (lines.length && lines[lines.length - 1]?.trim() === '') lines.pop();
  return lines.join('\n');

  /** One line or " · " part; null = leave it out (it had variables and all were empty). */
  function fillPart(part: string): string | null {
    let used = 0;
    let filled = 0;
    const text = part.replace(TOKEN, (match, name: string | undefined) => {
      if (match === '{{') return '{';
      if (match === '}}') return '}';
      if (!name || !isVariable(name)) return match;
      used++;
      const v = (values[name] ?? '').trim();
      if (!v) return EMPTY;
      filled++;
      // Line breaks inside a value would split the line rules; keep values on one line.
      return v.replace(/\s*\n\s*/g, ' ');
    });
    if (used > 0 && filled === 0) return null;
    return text.replace(EMPTY_WRAPPED, '').replaceAll(EMPTY, '');
  }
}

/** The fields a text uses, each once. */
export function shareVariablesIn(text: string): ShareTemplateVariable[] {
  const found = new Set<ShareTemplateVariable>();
  for (const m of text.matchAll(TOKEN)) if (m[1] && isVariable(m[1])) found.add(m[1]);
  return [...found];
}

export type ShareTemplateParts = {
  /** Said once, before the tasks: the greeting and any opening words. May be empty. */
  intro: string;
  /** Written for each task. Empty when the body has no field of a task. */
  task: string;
  /** Said once, after the tasks. May be empty. */
  outro: string;
  /** `{name}` could not be taken out of the task's part, so it comes with each task. */
  nameInTask: boolean;
};

/**
 * Splits a body for a message about several tasks (KD-98), so that "Hi {name}," is said once. It
 * looks at the fields, not at the words, so it works in any language:
 * - The task's part runs from the first to the last line with a field of a task (any but `{name}`).
 * - A line directly above or below, without a blank line between, belongs to the task too ("To
 *   do:" over "{title}"), unless a line with `{name}` comes first: "Hi {name}," never does.
 * - What is left at the top and at the end is said once.
 * - `{name}` within the task's part stays there: a sentence can't be cut safely.
 */
export function splitShareTemplate(body: string): ShareTemplateParts {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const fields = lines.map(shareVariablesIn);
  const ofTask = fields.map((f) => f.some((v) => v !== 'name'));
  let start = ofTask.indexOf(true);
  let end = ofTask.lastIndexOf(true);
  if (start < 0) return { intro: body, task: '', outro: '', nameInTask: false };
  const joins = (i: number) => !!lines[i]?.trim() && !fields[i]?.includes('name');
  while (joins(start - 1)) start--;
  while (joins(end + 1)) end++;
  return {
    intro: lines.slice(0, start).join('\n'),
    task: lines.slice(start, end + 1).join('\n'),
    outro: lines.slice(end + 1).join('\n'),
    nameInTask: fields.slice(start, end + 1).some((f) => f.includes('name')),
  };
}

/** Variable names in a body that the app does not know (shown as a hint in the editor). */
export function unknownShareVariables(body: string): string[] {
  const unknown = new Set<string>();
  for (const m of body.matchAll(TOKEN)) {
    if (m[1] && !isVariable(m[1])) unknown.add(m[1]);
  }
  return [...unknown];
}

// ---------- templates ----------

export interface ShareTemplate<TS = unknown> {
  name: string;
  body: string;
  /** The template it was copied from (a built-in id or own template id), or null. */
  copiedFrom: string | null;
  createdAt: TS;
  updatedAt: TS;
}

function cleanTemplateName(name: string): string {
  const n = name.replace(/\s+/g, ' ').trim();
  if (!n) throw new ContractError('required', 'name');
  if (n.length > SHARE_TEMPLATE_LIMITS.name) throw new ContractError('too_long', 'name');
  return n;
}

function cleanBody(body: string): string {
  const b = body.replace(/\r\n?/g, '\n');
  if (!b.trim()) throw new ContractError('required', 'body');
  if (b.length > SHARE_TEMPLATE_LIMITS.body) throw new ContractError('too_long', 'body');
  return b;
}

/** A new own template; throws ContractError ('too_many' at the limit, 'required', 'too_long'). */
export function buildShareTemplate<TS = ServerTimeMarker>(
  input: { name: string; body: string; copiedFrom?: string | null; existingCount: number },
  now?: TS,
): ShareTemplate<TS> {
  if (input.existingCount >= SHARE_TEMPLATE_LIMITS.count)
    throw new ContractError('too_many', 'shareTemplates');
  const t = serverTimeOr(now);
  const copiedFrom = input.copiedFrom ?? null;
  if (copiedFrom !== null && (!copiedFrom || copiedFrom.length > SHARE_TEMPLATE_LIMITS.id))
    throw new ContractError('invalid', 'copiedFrom');
  return {
    name: cleanTemplateName(input.name),
    body: cleanBody(input.body),
    copiedFrom,
    createdAt: t,
    updatedAt: t,
  };
}

/** Autosave of a name or body change. */
export function editShareTemplate<TS = ServerTimeMarker>(
  patch: { name?: string; body?: string },
  now?: TS,
): { name?: string; body?: string; updatedAt: TS } {
  return {
    ...(patch.name !== undefined ? { name: cleanTemplateName(patch.name) } : {}),
    ...(patch.body !== undefined ? { body: cleanBody(patch.body) } : {}),
    updatedAt: serverTimeOr(now),
  };
}

/** "Detailed (copy)", trimmed to the name limit. */
export function copyName(name: string, suffix = ' (copy)'): string {
  const max = SHARE_TEMPLATE_LIMITS.name - suffix.length;
  return `${name.trim().slice(0, max).trim()}${suffix}`;
}

// ---------- where a template is used ----------

export type ShareTemplateScope = 'global' | 'project' | 'status' | 'task';
export const SHARE_TEMPLATE_SCOPES: readonly ShareTemplateScope[] = [
  'global',
  'project',
  'status',
  'task',
];

/** One "use this template here" doc. Ids not needed by the scope are null. */
export interface ShareTemplateUse<TS = unknown> {
  scope: ShareTemplateScope;
  projectId: string | null;
  /** The status (column) id; scope `status` only. */
  statusId: string | null;
  taskId: string | null;
  templateId: string;
  updatedAt: TS;
}

export type ShareTemplateTarget =
  | { scope: 'global' }
  | { scope: 'project'; projectId: string }
  | { scope: 'status'; projectId: string; statusId: string }
  | { scope: 'task'; projectId: string; taskId: string };

const okId = (v: string | undefined, field: string): string => {
  if (!v || v.length > SHARE_TEMPLATE_LIMITS.id || v.includes('/') || v.includes('~'))
    throw new ContractError('invalid', field);
  return v;
};

/** Deterministic doc id: one use per place ("global", "project~P", "status~P~S", "task~P~T"). */
export function shareTemplateUseId(target: ShareTemplateTarget): string {
  switch (target.scope) {
    case 'global':
      return 'global';
    case 'project':
      return `project~${okId(target.projectId, 'projectId')}`;
    case 'status':
      return `status~${okId(target.projectId, 'projectId')}~${okId(target.statusId, 'statusId')}`;
    case 'task':
      return `task~${okId(target.projectId, 'projectId')}~${okId(target.taskId, 'taskId')}`;
  }
}

export function buildShareTemplateUse<TS = ServerTimeMarker>(
  target: ShareTemplateTarget,
  templateId: string,
  now?: TS,
): { id: string; data: ShareTemplateUse<TS> } {
  const id = shareTemplateUseId(target);
  return {
    id,
    data: {
      scope: target.scope,
      projectId: target.scope === 'global' ? null : target.projectId,
      statusId: target.scope === 'status' ? target.statusId : null,
      taskId: target.scope === 'task' ? target.taskId : null,
      templateId: okId(templateId, 'templateId'),
      updatedAt: serverTimeOr(now),
    },
  };
}

type UseLike = Pick<ShareTemplateUse, 'scope' | 'projectId' | 'statusId' | 'taskId' | 'templateId'>;

export type ResolvedShareTemplate = {
  templateId: string;
  /** Where it came from; `default` = nothing set (the first built-in). */
  source: ShareTemplateScope | 'default';
};

/**
 * Which template a share uses: task > status > project > global > the first built-in. A use whose
 * template no longer exists (deleted) is skipped. `templateExists` gets built-in and own ids.
 */
export function resolveShareTemplate(
  uses: readonly UseLike[],
  where: { projectId: string; statusId?: string | null; taskId?: string | null },
  templateExists: (id: string) => boolean,
): ResolvedShareTemplate {
  const find = (scope: ShareTemplateScope, match: (u: UseLike) => boolean) =>
    uses.find((u) => u.scope === scope && match(u) && templateExists(u.templateId));
  const candidates: [ShareTemplateScope, UseLike | undefined][] = [
    [
      'task',
      where.taskId
        ? find('task', (u) => u.projectId === where.projectId && u.taskId === where.taskId)
        : undefined,
    ],
    [
      'status',
      where.statusId
        ? find('status', (u) => u.projectId === where.projectId && u.statusId === where.statusId)
        : undefined,
    ],
    ['project', find('project', (u) => u.projectId === where.projectId)],
    ['global', find('global', () => true)],
  ];
  for (const [source, use] of candidates) if (use) return { templateId: use.templateId, source };
  return { templateId: DEFAULT_SHARE_TEMPLATE_ID, source: 'default' };
}

/** The use set exactly at a place (for "checked" rows in pickers), or null. */
export function shareTemplateUseAt(
  uses: readonly UseLike[],
  target: ShareTemplateTarget,
): UseLike | null {
  return (
    uses.find(
      (u) =>
        u.scope === target.scope &&
        (target.scope === 'global' ||
          (u.projectId === target.projectId &&
            (target.scope !== 'status' || u.statusId === target.statusId) &&
            (target.scope !== 'task' || u.taskId === target.taskId))),
    ) ?? null
  );
}

/**
 * The template a place falls back to when nothing is set exactly there (the "Default" option of
 * a picker): task → status → project → global → first built-in. `statusId` is the task's status
 * (task places only).
 */
export function fallbackShareTemplate(
  uses: readonly UseLike[],
  target: ShareTemplateTarget,
  templateExists: (id: string) => boolean,
  statusId: string | null = null,
): ResolvedShareTemplate {
  if (target.scope === 'global')
    return { templateId: DEFAULT_SHARE_TEMPLATE_ID, source: 'default' };
  const below: Record<ShareTemplateScope, readonly ShareTemplateScope[]> = {
    global: [],
    project: ['global'],
    status: ['project', 'global'],
    task: ['status', 'project', 'global'],
  };
  const allowed = below[target.scope];
  return resolveShareTemplate(
    uses.filter((u) => allowed.includes(u.scope)),
    {
      projectId: target.projectId,
      statusId: target.scope === 'status' ? null : statusId,
      taskId: null,
    },
    templateExists,
  );
}
