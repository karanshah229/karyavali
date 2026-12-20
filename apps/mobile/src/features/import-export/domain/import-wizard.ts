import {
  autoMapColumns,
  buildImportPayload,
  datesAmbiguous,
  defaultColumns,
  distinctValues,
  fieldTypesForValues,
  FIELD_LIMITS,
  guessStatusCategory,
  isChecklistColumn,
  liveFieldDefs,
  mapImportPriority,
  matchPersonByName,
  newFieldCount,
  readCsvRows,
  rowsFromKaryavaliJson,
  setColumnTarget,
  sortColumns,
  type Column,
  type ColumnMapping,
  type FieldDef,
  type FieldType,
  type ImportChoices,
  type ImportFile,
  type ImportPayload,
  type ImportProblem,
  type ImportRow,
  type ImportTarget,
  type MatchCandidate,
  type Priority,
  type StatusCategory,
} from '@karyavali/shared';

import { categoryFor } from '@/features/projects/domain/status-form';
import { getLocale } from '@/i18n/locale';

/**
 * P13 Import wizard, pure part (ux-spec 12B.14): which steps a file needs and their numbers,
 * column-mapping transitions on top of the shared mapping functions, default choices for
 * statuses, priorities and people, and the final `ImportChoices` / upload payload.
 * Everything here runs on the phone and offline; nothing reads or keeps phone numbers.
 */

export type WizardStep =
  'file' | 'where' | 'columns' | 'values' | 'people' | 'review' | 'importing';

export type CsvFile = Extract<ImportFile, { kind: 'jira_csv' | 'karyavali_csv' | 'csv' }>;
export type JsonFile = Extract<ImportFile, { kind: 'karyavali_json' }>;

/** What the target project looks like for mapping (new = nothing yet). */
export type TargetInfo =
  | { kind: 'new'; name: string }
  | {
      kind: 'existing';
      projectId: string;
      name: string;
      personal: boolean;
      columns: readonly Column[];
      tags: Record<string, { name: string }>;
      fieldDefs: Record<string, FieldDef<unknown>> | null | undefined;
    };

export const isCsv = (f: ImportFile): f is CsvFile => f.kind !== 'karyavali_json';

// ---------------------------------------------------------------- steps

/** Steps this file needs, in order, up to Review (steps 1, 2 and 6 always show). */
export function neededSteps(input: {
  file: ImportFile | null;
  mappings: readonly ColumnMapping[];
  target: TargetInfo['kind'];
  rows: readonly ImportRow[];
}): WizardStep[] {
  const steps: WizardStep[] = ['file', 'where'];
  const { file } = input;
  if (!file) return [...steps, 'review'];
  if (isCsv(file)) {
    steps.push('columns');
    if (input.mappings.some((m) => m.target === 'status' || m.target === 'priority'))
      steps.push('values');
    if (input.mappings.some((m) => m.target === 'assignees')) steps.push('people');
  } else {
    const hasStatusOrPriority = input.rows.some((r) => r.status || unknownPriority(r.priority));
    if (input.target === 'existing' || hasStatusOrPriority) steps.push('values');
    if (input.rows.some((r) => (r.assigneeIds?.length ?? 0) > 0 || r.assignees.length > 0))
      steps.push('people');
  }
  steps.push('review');
  return steps;
}

/**
 * "Step {n} of {m}" numbers for a step (null for Importing, which has no step line). Until a file
 * is chosen the steps it needs are unknown, so step 1 has no total (`m` null: "Step 1"), rather
 * than a count that changes once the file is read ("Step 1 of 3", then "Step 2 of 5").
 */
export function stepNumber(
  step: WizardStep,
  steps: readonly WizardStep[],
  fileChosen: boolean,
): { n: number; m: number | null } | null {
  const i = steps.indexOf(step);
  if (i < 0 || step === 'importing') return null;
  return { n: i + 1, m: fileChosen ? steps.length : null };
}

/** The step after / before `step` in this file's steps. */
export function nextStep(step: WizardStep, steps: readonly WizardStep[]): WizardStep {
  const i = steps.indexOf(step);
  return steps[i + 1] ?? 'importing';
}

export function previousStep(step: WizardStep, steps: readonly WizardStep[]): WizardStep | null {
  const i = steps.indexOf(step);
  return i > 0 ? (steps[i - 1] as WizardStep) : null;
}

// ---------------------------------------------------------------- dates

/** Does the phone's region write the day before the month (3/4 = 3 April)? */
export function phoneDayFirst(locale?: string): boolean {
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).formatToParts(new Date(2026, 2, 4));
    const day = parts.findIndex((p) => p.type === 'day');
    const month = parts.findIndex((p) => p.type === 'month');
    return day >= 0 && month >= 0 ? day < month : true;
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------- columns (step 3)

/** Column values (data rows) for one column index. */
export function columnValues(file: CsvFile, index: number): string[] {
  return file.rows.map((r) => (r[index] ?? '').trim());
}

/** First non-empty sample of a column ("e.g. Fix login button"). */
export function columnSample(file: CsvFile, index: number): string | null {
  return columnValues(file, index).find((v) => v.length > 0) ?? null;
}

/** Automatic mapping, against the target's live fields. */
export function initialMappings(file: CsvFile, target: TargetInfo): ColumnMapping[] {
  const fields =
    target.kind === 'existing'
      ? liveFieldDefs(target.fieldDefs).map(([id, d]) => ({ id, name: d.name }))
      : [];
  return autoMapColumns(file.headers, fields, file.kind);
}

/** Are any dated columns' values ambiguous (show the DATES section)? */
export function mappingDatesAmbiguous(file: CsvFile, mappings: readonly ColumnMapping[]): boolean {
  return mappings.some(
    (m) =>
      (m.target === 'due' ||
        m.target === 'start' ||
        (m.target === 'new_field' && m.newField?.type === 'date')) &&
      datesAmbiguous(columnValues(file, m.index)),
  );
}

export type MenuTarget = { kind: ImportTarget } | { kind: 'field'; fieldId: string; name: string };

/** Menu choices for a column, in order (Issue Type offers Tags first; Checklist only when it fits). */
export function targetMenu(
  file: CsvFile,
  mapping: ColumnMapping,
  target: TargetInfo,
): MenuTarget[] {
  const base: ImportTarget[] = [
    'title',
    'notes',
    'status',
    'priority',
    'tags',
    'assignees',
    'due',
    'start',
    'id',
    'parent',
  ];
  if (isChecklistColumn(columnValues(file, mapping.index))) base.push('checklist');
  let menu: MenuTarget[] = base.map((kind) => ({ kind }));
  if (/^issue type$/i.test(mapping.header.trim()))
    menu = [{ kind: 'tags' }, ...menu.filter((m) => m.kind !== 'tags')];
  if (target.kind === 'existing')
    for (const [id, d] of liveFieldDefs(target.fieldDefs))
      menu.push({ kind: 'field', fieldId: id, name: d.name });
  menu.push({ kind: 'new_field' }, { kind: 'skip' });
  return menu;
}

/** New-field types a column can fill, with the reason when it can't. */
export function newFieldTypes(file: CsvFile, index: number, dayFirst: boolean) {
  return fieldTypesForValues(columnValues(file, index), dayFirst);
}

/** Fields the project already has (count toward the 10-field limit). */
export function liveFieldCount(target: TargetInfo): number {
  return target.kind === 'existing' ? liveFieldDefs(target.fieldDefs).length : 0;
}

/** Too many new fields for the 10-field limit? */
export function fieldLimitExceeded(
  mappings: readonly ColumnMapping[],
  target: TargetInfo,
): boolean {
  return liveFieldCount(target) + newFieldCount(mappings) > FIELD_LIMITS.maxFields;
}

/**
 * A menu choice: returns the new mappings and, when another column lost its target, the
 * announcement parts ("Status moved from State to Column B").
 */
export function chooseTarget(
  mappings: readonly ColumnMapping[],
  index: number,
  choice: MenuTarget | { kind: 'new_field'; type: FieldType },
): { mappings: ColumnMapping[]; moved: { target: ImportTarget; from: string; to: string } | null } {
  const column = mappings.find((m) => m.index === index);
  const extra =
    choice.kind === 'field' && 'fieldId' in choice
      ? { fieldId: choice.fieldId }
      : choice.kind === 'new_field' && 'type' in choice
        ? { newField: { name: newFieldName(column?.header ?? ''), type: choice.type } }
        : {};
  const res = setColumnTarget(mappings, index, choice.kind, extra);
  return {
    mappings: res.mappings,
    moved:
      res.movedFrom !== null && column
        ? { target: choice.kind, from: res.movedFrom, to: column.header }
        : null,
  };
}

/** A new field's name from its column header ("Custom field (Room)" → "Room"), ≤ 24 characters. */
export function newFieldName(header: string): string {
  const m = /^custom field \((.+)\)$/i.exec(header.trim());
  const name = (m ? (m[1] as string) : header).trim() || 'Field';
  return name.slice(0, FIELD_LIMITS.fieldName);
}

// ---------------------------------------------------------------- rows

export type ReadRows = { rows: ImportRow[]; problems: ImportProblem[]; skipped: number };

/** Rows of the file with the current mapping (CSV) or of the chosen JSON project. */
export function readRows(
  file: ImportFile,
  opts: { mappings: readonly ColumnMapping[]; dayFirst: boolean; jsonIndex: number },
): ReadRows {
  if (isCsv(file)) return readCsvRows(file, opts.mappings, { dayFirst: opts.dayFirst });
  return { rows: rowsFromKaryavaliJson(file.data, opts.jsonIndex), problems: [], skipped: 0 };
}

/** Row count for the "detected" line. */
export function fileRowCount(file: ImportFile): number {
  if (isCsv(file)) return file.rows.length;
  return file.data.projects.reduce((n, p) => n + (p.tasks?.length ?? 0), 0);
}

// ---------------------------------------------------------------- values (step 4)

export type StatusChoice = { columnId: string } | { name: string; category: StatusCategory };

export type StatusValue = { key: string; value: string; count: number; hint: string | null };

const unknownPriority = (p: string | null) => !!p && mapImportPriority(p) === 'unknown';

/** Distinct status values with counts and their type hint (Jira Status Category / Status type). */
export function statusValues(rows: readonly ImportRow[]): StatusValue[] {
  return distinctValues(rows, (r) => r.status).map((v) => ({
    key: v.value.toLowerCase(),
    value: v.value,
    count: v.count,
    hint: rows.find((r) => r.status?.toLowerCase() === v.value.toLowerCase())?.statusType ?? null,
  }));
}

/** Priority values Karyavali doesn't recognise (only those are asked). */
export function unknownPriorityValues(rows: readonly ImportRow[]) {
  return distinctValues(rows, (r) => r.priority)
    .filter((v) => mapImportPriority(v.value) === 'unknown')
    .map((v) => ({ key: v.value.trim().toLowerCase(), value: v.value, count: v.count }));
}

export const MAX_NEW_STATUSES = 12;

/**
 * Default status targets (step 4). New project: a new status per value, typed from the hint or
 * the name (capped at 12; the rest join the first new status of the same type). Existing: the
 * status with the same name, else the first Not started status.
 */
export function defaultStatusChoices(
  values: readonly StatusValue[],
  target: TargetInfo,
): Record<string, StatusChoice> {
  const out: Record<string, StatusChoice> = {};
  if (target.kind === 'existing') {
    const cols = sortColumns([...target.columns]);
    const firstOpen = cols.find((c) => c.category === 'open') ?? cols[0];
    for (const v of values) {
      const same = cols.find((c) => c.name.trim().toLowerCase() === v.key.trim());
      const col = same ?? firstOpen;
      if (col) out[v.key] = { columnId: col.id };
    }
    return out;
  }
  const made: { name: string; category: StatusCategory }[] = [];
  for (const v of values) {
    const category = guessStatusCategory(v.value, v.hint);
    if (made.length < MAX_NEW_STATUSES) {
      const s = { name: v.value.trim().slice(0, 24), category };
      made.push(s);
      out[v.key] = s;
    } else {
      out[v.key] = made.find((m) => m.category === category) ?? (made[0] as StatusChoice);
    }
  }
  return out;
}

/** New statuses chosen (distinct by name). */
/** "New status" picked for a value in step 4: named after it, typed from the hint or the name. */
export function newStatusChoice(v: Pick<StatusValue, 'value' | 'hint'>): StatusChoice {
  return { name: v.value.trim().slice(0, 24), category: guessStatusCategory(v.value, v.hint) };
}

/**
 * D5 "Counts as done" on a new status in step 4 (the same rule as J7's switch, `categoryFor`):
 * on → done; off → a not-done type is kept, else In progress. Every value mapped to the same new
 * status changes with it. Returns the choices that change (to merge into the overrides).
 */
export function setNewStatusDone(
  choices: Record<string, StatusChoice>,
  key: string,
  countsAsDone: boolean,
): Record<string, StatusChoice> {
  const current = choices[key];
  if (!current || !('name' in current)) return {};
  const category = categoryFor(countsAsDone, { first: false, current: current.category });
  const name = current.name.toLowerCase();
  const next = { name: current.name, category };
  const out: Record<string, StatusChoice> = {};
  for (const [k, c] of Object.entries(choices))
    if ('name' in c && c.name.toLowerCase() === name) out[k] = next;
  return out;
}

export function newStatusNames(choices: Record<string, StatusChoice>): string[] {
  const names = new Set<string>();
  for (const c of Object.values(choices)) if ('name' in c) names.add(c.name.toLowerCase());
  return [...names];
}

/**
 * Where rows without a status go, and the statuses a new project must add so it has a Not
 * started and a Done status ("Added: Done").
 */
export function statusPlan(
  choices: Record<string, StatusChoice>,
  target: TargetInfo,
): { defaultStatus: StatusChoice; added: { name: string; category: StatusCategory }[] } {
  if (target.kind === 'existing') {
    const cols = sortColumns([...target.columns]);
    const firstOpen = cols.find((c) => c.category === 'open') ?? cols[0];
    return { defaultStatus: { columnId: firstOpen?.id ?? '' }, added: [] };
  }
  const news = Object.values(choices).filter(
    (c): c is { name: string; category: StatusCategory } => 'name' in c,
  );
  const added: { name: string; category: StatusCategory }[] = [];
  // Missing statuses get the default names in the app language ("To do", "Done"; D16).
  const names = defaultColumns(getLocale());
  let open = news.find((c) => c.category === 'open');
  if (!open) {
    open = { name: names[0]?.name ?? 'To do', category: 'open' };
    added.push(open);
  }
  if (!news.some((c) => c.category === 'done'))
    added.push({ name: names[2]?.name ?? 'Done', category: 'done' });
  return { defaultStatus: open, added };
}

// ---------------------------------------------------------------- people (step 5)

export type PersonChoice = {
  personId: string | null;
  reason: 'name' | 'account' | 'picked' | null;
  /** "{n} people are called {name}. Choose one." */
  ambiguous?: number;
};

export type PersonValue = { key: string; name: string; count: number };

/** Distinct assignee values: names (CSV) or person ids (Karyavali JSON). */
export function personValues(rows: readonly ImportRow[], json: boolean): PersonValue[] {
  if (json) {
    const map = new Map<string, PersonValue>();
    for (const r of rows)
      (r.assigneeIds ?? []).forEach((id, i) => {
        const cur = map.get(id.toLowerCase());
        if (cur) cur.count++;
        else
          map.set(id.toLowerCase(), {
            key: id.toLowerCase(),
            name: r.assignees[i] ?? id,
            count: 1,
          });
      });
    return [...map.values()];
  }
  return distinctValues(rows, (r) => r.assignees).map((v) => ({
    key: v.value.toLowerCase(),
    name: v.value,
    count: v.count,
  }));
}

/**
 * Default people (step 5): JSON ids carry over ("Matched by account"); names match one person
 * exactly (ignoring case and accents), never emails or names shared by several people.
 */
export function defaultPersonChoices(
  values: readonly PersonValue[],
  candidates: readonly MatchCandidate[],
  json: boolean,
  jsonIds: readonly string[] = [],
): Record<string, PersonChoice> {
  const out: Record<string, PersonChoice> = {};
  for (const v of values) {
    if (json) {
      const id = jsonIds.find((x) => x.toLowerCase() === v.key) ?? v.key;
      const byName = matchPersonByName(v.name, candidates);
      out[v.key] =
        byName && 'personId' in byName && byName.personId !== id
          ? { personId: byName.personId, reason: 'name' }
          : { personId: id, reason: 'account' };
      continue;
    }
    const m = matchPersonByName(v.name, candidates);
    if (m && 'personId' in m) out[v.key] = { personId: m.personId, reason: 'name' };
    else if (m && 'ambiguous' in m)
      out[v.key] = { personId: null, reason: null, ambiguous: m.ambiguous };
    else out[v.key] = { personId: null, reason: null };
  }
  return out;
}

// ---------------------------------------------------------------- choices and payload

export type WizardChoices = {
  fileName: string;
  sourceKind: ImportChoices['sourceKind'];
  timeZone: string;
  target: ImportPayload['target'];
  targetInfo: TargetInfo;
  addPeopleAsMembers: boolean;
  mappings: readonly ColumnMapping[];
  /** Step 3 date order: day first ("3 April") or month first ("March 4"). Default day first. */
  dayFirst?: boolean;
  /** JSON fields by id (`json:{id}`), from the chosen file project. */
  jsonFields?: readonly {
    id: string;
    name: string;
    type: FieldType;
    options: { id: string; name: string }[];
  }[];
  statuses: Record<string, StatusChoice>;
  priorities: Record<string, Priority | null>;
  people: Record<string, PersonChoice>;
};

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Field choices: mapped CSV columns, or JSON fields matched by name and type (≤ 10 fields). */
export function fieldChoices(c: WizardChoices): ImportChoices['fields'] {
  const out: ImportChoices['fields'] = {};
  const t = c.targetInfo;
  const live = t.kind === 'existing' ? liveFieldDefs(t.fieldDefs) : [];
  const asExisting = (id: string, d: FieldDef<unknown>) => ({
    fieldId: id,
    type: d.type,
    ...(d.type === 'select' ? { options: d.options.map((o) => ({ id: o.id, name: o.name })) } : {}),
  });
  let room = FIELD_LIMITS.maxFields - live.length;
  for (const m of c.mappings) {
    if (m.target === 'field' && m.fieldId) {
      const def = live.find(([id]) => id === m.fieldId);
      if (def) out[`field:${m.fieldId}`] = asExisting(def[0], def[1]);
    } else if (m.target === 'new_field' && m.newField && room > 0) {
      out[`new:${m.index}`] = { name: m.newField.name, type: m.newField.type };
      room--;
    }
  }
  for (const f of c.jsonFields ?? []) {
    const same = live.find(([, d]) => d.type === f.type && fold(d.name) === fold(f.name));
    if (same) out[`json:${f.id}`] = asExisting(same[0], same[1]);
    else if (room > 0) {
      out[`json:${f.id}`] = { name: f.name.slice(0, FIELD_LIMITS.fieldName), type: f.type };
      room--;
    }
  }
  return out;
}

/** Tag names (lowercase) → tag ids of an existing project (others become new tags). */
export function existingTagIds(t: TargetInfo): Record<string, string> {
  if (t.kind !== 'existing') return {};
  const out: Record<string, string> = {};
  for (const [id, tag] of Object.entries(t.tags)) out[tag.name.trim().toLowerCase()] = id;
  return out;
}

/** The shared `ImportChoices` from the wizard state. */
export function toImportChoices(c: WizardChoices): ImportChoices {
  const people: Record<string, string> = {};
  for (const [key, p] of Object.entries(c.people)) if (p.personId) people[key] = p.personId;
  return {
    fileName: c.fileName,
    sourceKind: c.sourceKind,
    timeZone: c.timeZone,
    target: c.target,
    addPeopleAsMembers:
      c.targetInfo.kind === 'existing' && c.targetInfo.personal ? false : c.addPeopleAsMembers,
    statuses: c.statuses,
    defaultStatus: statusPlan(c.statuses, c.targetInfo).defaultStatus,
    priorities: c.priorities,
    existingTags: existingTagIds(c.targetInfo),
    fields: fieldChoices(c),
    people,
    dayFirst: c.dayFirst ?? true,
  };
}

/**
 * JSON rows with "Leave unassigned" people removed (the shared builder keeps file person ids
 * otherwise), so the choice is honoured.
 */
export function applyJsonPeople(
  rows: readonly ImportRow[],
  people: Record<string, PersonChoice>,
): ImportRow[] {
  return rows.map((r) => {
    if (!r.assigneeIds?.length) return r;
    const keep = r.assigneeIds
      .map((id, i) => ({ id, name: r.assignees[i] ?? id }))
      .filter((x) => people[x.id.toLowerCase()]?.personId);
    return { ...r, assigneeIds: keep.map((x) => x.id), assignees: keep.map((x) => x.name) };
  });
}

/** The upload payload, plus statuses a new project must add (Not started / Done). */
export function buildPayload(
  rows: readonly ImportRow[],
  read: { problems: readonly ImportProblem[]; skipped: number },
  c: WizardChoices,
): ImportPayload {
  const json = c.sourceKind === 'karyavali_json';
  const finalRows = json ? applyJsonPeople(rows, c.people) : rows;
  const payload = buildImportPayload(finalRows, toImportChoices(c), read.problems, read.skipped);
  const { added } = statusPlan(c.statuses, c.targetInfo);
  for (const a of added) {
    const exists = payload.statuses.some(
      (s) => !s.columnId && s.name?.toLowerCase() === a.name.toLowerCase(),
    );
    if (!exists)
      payload.statuses.push({
        ref: `s${payload.statuses.length + 1}`,
        name: a.name,
        category: a.category,
      });
  }
  return payload;
}
