/**
 * Import and export (M4, J6/J7; ux-spec 12B.11–12B.14, E77–E79, A82–A85,
 * A92–A94; decisions-log 2026-12-05 "J6" and "M4 spec validated" 3).
 *
 * Import runs in two halves:
 * 1. On the phone (offline): `readImportFile` → `autoMapColumns` →
 *    `readCsvRows` / `rowsFromKaryavaliJson` → the person checks columns,
 *    statuses, priorities and people (P13 steps 2–6) → `buildImportPayload`.
 * 2. On the server: the app uploads the payload JSON to Storage
 *    `imports/{pid}/{importId}.json` (≤ 5 MB), then creates
 *    `people/{pid}/imports/{importId}` (`buildImportJob`, state `queued`).
 *    The `onImportJobWrite` Function writes the project, statuses, tags,
 *    fields and tasks (`imp_{importId}_{row}`, resumable, never duplicated),
 *    relations, History ("imported this from {file} ({ID})"), one Inbox row
 *    per assignee and one for the importer, then deletes the upload.
 *
 * People: matched on the phone by phone number (`matchContacts`, hashed) or
 * a unique exact name (`matchPersonByName`); the payload carries person ids.
 * A payload may instead carry `phoneE164` for a person: the server only
 * hashes it to look the person up and never stores it (A92).
 *
 * Export runs on the server (`exportData` callable, `ExportRequest`); the
 * JSON format (`KaryavaliExport`) is also the import contract.
 */
import { guardCell, unguardCell, parseCsv, decodeImportBytes, type CsvParseResult } from './csv';
import { isYmdKey } from './dates';
import {
  PRIORITIES,
  type FieldType,
  type FieldValue,
  type Priority,
  type StatusCategory,
  type TaskSource,
} from './types';
import { isFieldType } from './fields';
import { serverTimeOr, type ServerTimeMarker } from './contracts';

export const IMPORT_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxTasks: 2_000,
  maxNewStatuses: 12,
  maxProblems: 100,
  title: 200,
  notes: 10_000,
  maxDepth: 3,
  maxAssignees: 10,
  importRef: 32,
  maxNewFields: 10,
  maxTags: 100,
  /** "Imported {n} tasks" rows stay in P11 this long. */
  statusRowDays: 7,
} as const;

export const IMPORT_SOURCE_KINDS = ['jira_csv', 'karyavali_csv', 'csv', 'karyavali_json'] as const;
export type ImportSourceKind = (typeof IMPORT_SOURCE_KINDS)[number];

/** Step 1 errors (12B.14). */
export const IMPORT_FILE_ERRORS = [
  'empty',
  'too_big',
  'too_many',
  'not_supported',
  'newer_version',
  'encoding',
] as const;
export type ImportFileError = (typeof IMPORT_FILE_ERRORS)[number];

/** Current Karyavali JSON version (export and import). */
export const KARYAVALI_JSON_VERSION = 1;

export type ImportFile =
  | {
      kind: 'jira_csv' | 'karyavali_csv' | 'csv';
      headers: string[];
      /** Data rows (header removed), each with its file line number. */
      rows: string[][];
      lines: number[];
      /** Indexes into `rows` that couldn't be read ("Check its quotes"). */
      badRows: number[];
    }
  | { kind: 'karyavali_json'; data: KaryavaliExport };

/** Step 1: read, decode and recognise a chosen file. */
export function readImportFile(
  bytes: Uint8Array,
  fileName: string,
): ImportFile | { error: ImportFileError } {
  if (bytes.length === 0) return { error: 'empty' };
  if (bytes.length > IMPORT_LIMITS.maxBytes) return { error: 'too_big' };
  const decoded = decodeImportBytes(bytes);
  if ('error' in decoded) return { error: decoded.error };
  const text = decoded.text;
  if (!text.trim()) return { error: 'empty' };
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.json') || /^\s*[{[]/.test(text)) {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return { error: 'not_supported' };
    }
    const d = data as Partial<KaryavaliExport> | null;
    if (!d || d.format !== 'karyavali' || !Array.isArray(d.projects))
      return { error: 'not_supported' };
    if (typeof d.version !== 'number' || d.version > KARYAVALI_JSON_VERSION)
      return { error: 'newer_version' };
    const count = d.projects.reduce(
      (n, p) => n + (Array.isArray(p?.tasks) ? p.tasks.length : 0),
      0,
    );
    if (count > IMPORT_LIMITS.maxTasks) return { error: 'too_many' };
    return { kind: 'karyavali_json', data: d as KaryavaliExport };
  }
  if (lower.endsWith('.json')) return { error: 'not_supported' };
  const parsed: CsvParseResult = parseCsv(text);
  const [header, ...rows] = parsed.rows;
  if (!header || header.filter((h) => h.trim()).length === 0) return { error: 'not_supported' };
  if (rows.length === 0) return { error: 'empty' };
  if (rows.length > IMPORT_LIMITS.maxTasks) return { error: 'too_many' };
  const headers = header.map((h) => h.trim());
  return {
    kind: detectCsvKind(headers),
    headers,
    rows,
    lines: parsed.lines.slice(1),
    badRows: parsed.badRows.filter((i) => i > 0).map((i) => i - 1),
  };
}

/** Jira's "CSV (all fields)", Karyavali's own CSV, or any spreadsheet. */
export function detectCsvKind(headers: readonly string[]): 'jira_csv' | 'karyavali_csv' | 'csv' {
  const h = headers.map((x) => x.toLowerCase());
  if (h.includes('issue key') && h.includes('summary')) return 'jira_csv';
  if (h[0] === 'id' && h[1] === 'title' && h.includes('status type')) return 'karyavali_csv';
  return 'csv';
}

// ---------------------------------------------------------------- column mapping (step 3)

export const IMPORT_TARGETS = [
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
  'checklist',
  'field',
  'new_field',
  'skip',
  // Used silently (never a menu choice): Jira Status Category / Karyavali "Status type",
  // Jira "Issue id" (parent matching), relation links, Karyavali "Archived".
  'status_type',
  'issue_id',
  'relation_blocks_in',
  'relation_blocks_out',
  'relation_relates',
  'archived',
] as const;
export type ImportTarget = (typeof IMPORT_TARGETS)[number];

export interface ColumnMapping {
  index: number;
  header: string;
  target: ImportTarget;
  /** target `field`: an existing field of the target project. */
  fieldId?: string | null;
  /** target `new_field`: the field to make. */
  newField?: { name: string; type: FieldType } | null;
}

/** Targets that take one column only (Tags may take several; silent ones are free). */
export const SINGLE_COLUMN_TARGETS: readonly ImportTarget[] = [
  'title',
  'notes',
  'status',
  'priority',
  'assignees',
  'due',
  'start',
  'id',
  'parent',
  'checklist',
];

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** "Custom field (Name)" → "Name" (Jira). */
export function jiraHeaderName(header: string): string {
  const m = /^custom field \((.+)\)$/i.exec(header.trim());
  return m ? (m[1] as string).trim() : header.trim();
}

const AUTO: [string[], ImportTarget][] = [
  [['summary', 'title', 'name', 'task'], 'title'],
  [['description', 'notes', 'details'], 'notes'],
  [['status', 'state', 'column', 'list'], 'status'],
  [['priority'], 'priority'],
  [['labels', 'tags', 'label', 'tag'], 'tags'],
  [['assignee', 'assignees', 'owner', 'person'], 'assignees'],
  [['due date', 'due', 'deadline'], 'due'],
  [['start date', 'start'], 'start'],
  [['issue key', 'id', 'key'], 'id'],
  [['parent', 'parent id', 'parent key'], 'parent'],
  [['checklist'], 'checklist'],
  [['status category', 'status type'], 'status_type'],
  [['issue id'], 'issue_id'],
  [['archived'], 'archived'],
];

/**
 * Automatic mapping (12B.14 step 3 table), all editable. A header matching
 * an existing field name maps to that field. Repeated "Labels" columns all
 * go to Tags; a second column for a single target becomes "Don't import".
 */
export function autoMapColumns(
  headers: readonly string[],
  existingFields: readonly { id: string; name: string }[] = [],
  kind: ImportSourceKind = 'csv',
): ColumnMapping[] {
  const taken = new Set<ImportTarget>();
  return headers.map((raw, index) => {
    const header = raw.trim();
    const h = norm(header);
    const name = norm(jiraHeaderName(header));
    let target: ImportTarget = 'skip';
    if (/^inward issue link \(blocks\)$/.test(h)) target = 'relation_blocks_in';
    else if (/^outward issue link \(blocks\)$/.test(h)) target = 'relation_blocks_out';
    else if (/^(inward|outward) issue link \(relates\)$/.test(h)) target = 'relation_relates';
    else if (h === 'custom field (start date)') target = 'start';
    else {
      const hit = AUTO.find(([names]) => names.includes(h));
      if (hit) target = hit[1];
    }
    // Karyavali CSV "Parent ID" (the ID of the parent row), Jira "Parent" / "Parent id".
    if (h === 'parent id' && kind === 'jira_csv') target = 'parent';
    let fieldId: string | null = null;
    if (target === 'skip') {
      const f = existingFields.find((x) => norm(x.name) === name);
      if (f) {
        target = 'field';
        fieldId = f.id;
      }
    }
    if (SINGLE_COLUMN_TARGETS.includes(target)) {
      if (taken.has(target)) target = 'skip';
      else taken.add(target);
    }
    return { index, header, target, fieldId, newField: null };
  });
}

/**
 * Apply a menu choice (step 3 rules): picking a single target that another
 * column has moves it here and sets the other to "Don't import". Returns
 * the new mappings and the header that lost it (announced), if any.
 */
export function setColumnTarget(
  mappings: readonly ColumnMapping[],
  index: number,
  target: ImportTarget,
  extra: { fieldId?: string | null; newField?: { name: string; type: FieldType } | null } = {},
): { mappings: ColumnMapping[]; movedFrom: string | null } {
  let movedFrom: string | null = null;
  const out = mappings.map((m): ColumnMapping => {
    if (m.index === index)
      return { ...m, target, fieldId: extra.fieldId ?? null, newField: extra.newField ?? null };
    const clash =
      (SINGLE_COLUMN_TARGETS.includes(target) && m.target === target) ||
      (target === 'field' && m.target === 'field' && m.fieldId && m.fieldId === extra.fieldId);
    if (clash) {
      movedFrom = m.header;
      return { ...m, target: 'skip', fieldId: null, newField: null };
    }
    return m;
  });
  return { mappings: out, movedFrom };
}

/** Is Title mapped (the "Next" button needs it)? */
export function hasTitleColumn(mappings: readonly ColumnMapping[]): boolean {
  return mappings.some((m) => m.target === 'title');
}

/** New fields asked for in the mapping (count toward the 10-field limit). */
export function newFieldCount(mappings: readonly ColumnMapping[]): number {
  return mappings.filter((m) => m.target === 'new_field').length;
}

/**
 * Which new-field types a column's values can fill (step 3 "types the
 * values can't fill are dimmed"): Select needs ≤ 20 distinct values, Number
 * numbers, Date dates, Yes or no yes/no words. Text always fits.
 */
export function fieldTypesForValues(
  values: readonly string[],
  dayFirst: boolean,
): Record<
  FieldType,
  { ok: boolean; reason?: 'too_many_values' | 'not_numbers' | 'not_dates' | 'not_yes_no' }
> {
  const v = values.map((x) => x.trim()).filter(Boolean);
  const distinct = new Set(v.map((x) => x.toLowerCase()));
  return {
    text: { ok: true },
    number: v.every((x) => parseImportNumber(x) !== null)
      ? { ok: true }
      : { ok: false, reason: 'not_numbers' },
    date: v.every((x) => parseImportDate(x, dayFirst) !== null)
      ? { ok: true }
      : { ok: false, reason: 'not_dates' },
    select: distinct.size <= 20 ? { ok: true } : { ok: false, reason: 'too_many_values' },
    yesno: v.every((x) => parseYesNo(x) !== null)
      ? { ok: true }
      : { ok: false, reason: 'not_yes_no' },
  };
}

// ---------------------------------------------------------------- values

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const pad = (n: number) => String(n).padStart(2, '0');

function validDay(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= days;
}

function year(y: string): number {
  const n = Number(y);
  return y.length <= 2 ? 2000 + n : n;
}

function hm(h: string | undefined, m: string | undefined, ampm: string | undefined): string | null {
  if (h === undefined) return null;
  let hour = Number(h);
  const min = Number(m ?? '0');
  if (ampm) {
    const pm = ampm.toLowerCase() === 'pm';
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  }
  if (hour > 23 || min > 59) return null;
  return `${pad(hour)}:${pad(min)}`;
}

/**
 * Read a date from a file (step 3/6): ISO (`2026-12-05`, `2026-12-05 15:00`,
 * `2026-12-05T15:00:00Z`), Jira's default `dd/MMM/yy h:mm a`
 * (`05/Dec/26 3:15 PM`, English months), `5 Dec 2026`, `Dec 5, 2026`, and
 * numeric `03/04/2026` (day first when `dayFirst`), `-` and `.` too.
 * Returns the calendar day and the wall-clock time if there was one.
 */
export function parseImportDate(
  value: string,
  dayFirst: boolean,
): { date: string; time: string | null } | null {
  const v = value.trim();
  if (!v) return null;
  let m =
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i.exec(
      v,
    );
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (!validDay(y, mo, d)) return null;
    return { date: `${y}-${pad(mo)}-${pad(d)}`, time: hm(m[4], m[5], undefined) };
  }
  m =
    /^(\d{1,2})[/\- ]([A-Za-z]{3})[A-Za-z]*[/\- ,]+(\d{2}|\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?$/.exec(
      v,
    );
  if (m) {
    const mo = MONTHS.indexOf((m[2] as string).toLowerCase()) + 1;
    const [d, y] = [Number(m[1]), year(m[3] as string)];
    if (mo < 1 || !validDay(y, mo, d)) return null;
    const time = m[4] !== undefined ? hm(m[4], m[5], m[6]) : null;
    if (m[4] !== undefined && time === null) return null;
    return { date: `${y}-${pad(mo)}-${pad(d)}`, time };
  }
  m = /^([A-Za-z]{3})[A-Za-z]*\.? (\d{1,2}),? (\d{4})$/.exec(v);
  if (m) {
    const mo = MONTHS.indexOf((m[1] as string).toLowerCase()) + 1;
    const [d, y] = [Number(m[2]), Number(m[3])];
    if (mo < 1 || !validDay(y, mo, d)) return null;
    return { date: `${y}-${pad(mo)}-${pad(d)}`, time: null };
  }
  m =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?$/.exec(
      v,
    );
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = year(m[3] as string);
    let [d, mo] = dayFirst ? [a, b] : [b, a];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    if (!validDay(y, mo, d)) return null;
    const time = m[4] !== undefined ? hm(m[4], m[5], m[6]) : null;
    return { date: `${y}-${pad(mo)}-${pad(d)}`, time };
  }
  return null;
}

/** Do these values have numeric dates where day and month could swap (step 3 "DATES")? */
export function datesAmbiguous(values: readonly string[]): boolean {
  return values.some((v) => {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})/.exec(v.trim());
    if (!m) return false;
    const a = Number(m[1]);
    const b = Number(m[2]);
    return a !== b && a <= 12 && b <= 12;
  });
}

/** A number from a file: "1250", "1,250.50", "-3.5"; null when unreadable. */
export function parseImportNumber(value: string): number | null {
  const v = value.trim().replace(/[\s,_]/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10_000) / 10_000 : null;
}

/** Yes / no words (Yes or no fields and Karyavali's "Archived"). */
export function parseYesNo(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (['yes', 'y', 'true', '1', 'on', 'x', '✓', 'done'].includes(v)) return true;
  if (['no', 'n', 'false', '0', 'off', ''].includes(v)) return false;
  return null;
}

/** Priority words recognised without asking (step 4); `unknown` for others, null for empty. */
export function mapImportPriority(value: string): Priority | null | 'unknown' {
  const v = value.trim().toLowerCase();
  if (!v || v === 'none') return null;
  if (['highest', 'critical', 'blocker', 'urgent'].includes(v)) return 'urgent';
  if (['high', 'major'].includes(v)) return 'high';
  if (['medium', 'normal'].includes(v)) return 'medium';
  if (['low', 'lowest', 'minor', 'trivial'].includes(v)) return 'low';
  return 'unknown';
}

/**
 * Status type for a new status (step 4): from Jira's Status Category or
 * Karyavali's "Status type", else from words in the name.
 */
export function guessStatusCategory(name: string, typeHint?: string | null): StatusCategory {
  const h = (typeHint ?? '').trim().toLowerCase();
  if (h === 'done' || h === 'complete') return 'done';
  if (h === 'in progress' || h === 'in_progress') return 'in_progress';
  if (h === 'to do' || h === 'not started' || h === 'open' || h === 'new') return 'open';
  const n = name.toLowerCase();
  if (/(done|closed|complete|resolved|finished)/.test(n)) return 'done';
  if (/(progress|doing|review|testing|active)/.test(n)) return 'in_progress';
  return 'open';
}

/** Karyavali's checklist cell: "[x] Chargers; [ ] Medicines". Null when not in that format. */
export function parseChecklistCell(value: string): { text: string; done: boolean }[] | null {
  const v = value.trim();
  if (!v) return [];
  const parts = v.split(/;\s*(?=\[[ xX]\])/);
  const out: { text: string; done: boolean }[] = [];
  for (const p of parts) {
    const m = /^\[([ xX])\]\s*(.*)$/.exec(p.trim().replace(/;$/, ''));
    if (!m) return null;
    const text = (m[2] as string).trim();
    if (text) out.push({ text, done: (m[1] as string).toLowerCase() === 'x' });
  }
  return out;
}

/** Write a checklist cell (export). */
export function formatChecklistCell(items: readonly { text: string; done: boolean }[]): string {
  return items.map((i) => `[${i.done ? 'x' : ' '}] ${i.text.replace(/;/g, ',')}`).join('; ');
}

/** Is a column in Karyavali's checklist format ("Checklist" is offered only then)? */
export function isChecklistColumn(values: readonly string[]): boolean {
  const filled = values.filter((v) => v.trim());
  return filled.length > 0 && filled.every((v) => parseChecklistCell(v) !== null);
}

// ---------------------------------------------------------------- people (step 5)

const foldName = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Names that look like email addresses never match (Karyavali has no email). */
export function looksLikeEmail(name: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name.trim());
}

/** A person the importer can see, with every name they go by on this phone (L2 + profile). */
export interface MatchCandidate {
  personId: string;
  names: readonly string[];
}

/**
 * Match a file name to one person (A93): exact name ignoring case and
 * accents, unique only. Two people with that name → `{ ambiguous: n }`
 * ("{n} people are called {name}. Choose one."); emails and no match → null.
 */
export function matchPersonByName(name: string, people: readonly MatchCandidate[]): NameMatch {
  return personMatcher(people)(name);
}

export type NameMatch = { personId: string } | { ambiguous: number } | null;

/**
 * `matchPersonByName` for many names against the same people: their names are read once, when the
 * first name is asked for.
 */
export function personMatcher(people: readonly MatchCandidate[]): (name: string) => NameMatch {
  let idsByName: Map<string, Set<string>> | null = null;
  const read = () => {
    const map = new Map<string, Set<string>>();
    for (const { personId, names } of people)
      for (const n of names) {
        const key = foldName(n);
        const ids = map.get(key);
        if (ids) ids.add(personId);
        else map.set(key, new Set([personId]));
      }
    return map;
  };
  return (name) => {
    if (!name.trim() || looksLikeEmail(name)) return null;
    idsByName ??= read();
    const ids = [...(idsByName.get(foldName(name)) ?? [])];
    if (ids.length === 1) return { personId: ids[0] as string };
    return ids.length > 1 ? { ambiguous: ids.length } : null;
  };
}

// ---------------------------------------------------------------- rows

/** One task as read from a file (before the person's choices are applied). */
export interface ImportRow {
  /** Row number in the file (1 = first data row). */
  row: number;
  title: string;
  notes: string;
  status: string | null;
  statusType: string | null;
  priority: string | null;
  tags: string[];
  assignees: string[];
  due: { date: string; time: string | null } | null;
  start: { date: string; time: string | null } | null;
  /** The ID column (Jira key or Karyavali ID). */
  ref: string | null;
  /** Jira "Issue id" (numeric), also matched by parent. */
  issueId: string | null;
  parentRef: string | null;
  checklist: { text: string; done: boolean }[];
  /** Field values by mapping key (`field:{fieldId}` or `new:{index}`), raw text. */
  fields: Record<string, string>;
  /** Relations to other rows by their ref (Blocks / Relates). */
  blockedBy: string[];
  relatesTo: string[];
  archived: boolean;
  /** Karyavali JSON: person ids already in the file ("Matched by account"). */
  assigneeIds?: string[];
}

export type ImportProblem =
  | { code: 'no_title'; row: number }
  | { code: 'bad_row'; row: number }
  | { code: 'bad_date'; row: number; value: string; target: string }
  | { code: 'bad_number'; row: number; value: string; field: string }
  | { code: 'title_cut'; row: number }
  | { code: 'notes_cut'; row: number }
  | { code: 'parent_missing'; row: number; ref: string }
  | { code: 'too_deep'; row: number; ref: string }
  | { code: 'too_many_assignees'; row: number; count: number }
  | { code: 'relation_missing'; row: number; ref: string };

/** Problem sentences (12B.14 step 6, English; the app owns final strings). */
export function problemText(p: ImportProblem): string {
  switch (p.code) {
    case 'no_title':
      return `Row ${p.row} has no title and is skipped.`;
    case 'bad_row':
      return `Row ${p.row} couldn't be read and is skipped. Check its quotes.`;
    case 'bad_date':
      return `Row ${p.row}: "${p.value}" isn't a date. ${p.target} is left empty.`;
    case 'bad_number':
      return `Row ${p.row}: "${p.value}" isn't a number. ${p.field} is left empty.`;
    case 'title_cut':
      return `Row ${p.row}: the title was shortened to 200 characters.`;
    case 'notes_cut':
      return `Row ${p.row}: notes were shortened to 10,000 characters.`;
    case 'parent_missing':
      return `Row ${p.row}: parent ${p.ref} isn't in the file, so it's a top-level task.`;
    case 'too_deep':
      return `Row ${p.row} is more than 3 levels deep, so it's a subtask of ${p.ref}.`;
    case 'too_many_assignees':
      return `Row ${p.row}: ${p.count} assignees. Only the first 10 are kept.`;
    case 'relation_missing':
      return `Row ${p.row}: relation to ${p.ref} skipped. That task isn't in the file.`;
    default:
      return '';
  }
}

const splitList = (v: string) =>
  v
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * Read CSV data rows with a column mapping (steps 3→4). Rows without a
 * title and unreadable rows are skipped (problems). Karyavali CSVs have the
 * export's apostrophe guard removed.
 */
export function readCsvRows(
  file: Extract<ImportFile, { kind: 'jira_csv' | 'karyavali_csv' | 'csv' }>,
  mappings: readonly ColumnMapping[],
  opts: { dayFirst: boolean },
): { rows: ImportRow[]; problems: ImportProblem[]; skipped: number } {
  const problems: ImportProblem[] = [];
  const rows: ImportRow[] = [];
  const karyavali = file.kind === 'karyavali_csv';
  let skipped = 0;
  const bad = new Set(file.badRows);
  file.rows.forEach((cells, i) => {
    const rowNo = i + 1;
    if (bad.has(i)) {
      problems.push({ code: 'bad_row', row: rowNo });
      skipped++;
      return;
    }
    const cell = (m: ColumnMapping) => {
      const v = (cells[m.index] ?? '').trim();
      return karyavali ? unguardCell(v) : v;
    };
    const r: ImportRow = {
      row: rowNo,
      title: '',
      notes: '',
      status: null,
      statusType: null,
      priority: null,
      tags: [],
      assignees: [],
      due: null,
      start: null,
      ref: null,
      issueId: null,
      parentRef: null,
      checklist: [],
      fields: {},
      blockedBy: [],
      relatesTo: [],
      archived: false,
    };
    for (const m of mappings) {
      const v = cell(m);
      if (!v) continue;
      switch (m.target) {
        case 'title':
          r.title = v.replace(/[\r\n]+/g, ' ').trim();
          break;
        case 'notes':
          r.notes = v;
          break;
        case 'status':
          r.status = v;
          break;
        case 'status_type':
          r.statusType = v;
          break;
        case 'priority':
          r.priority = v;
          break;
        case 'tags':
          for (const t of file.kind === 'jira_csv' ? [v] : splitList(v))
            if (!r.tags.some((x) => x.toLowerCase() === t.toLowerCase())) r.tags.push(t);
          break;
        case 'assignees':
          r.assignees = file.kind === 'jira_csv' ? [v] : splitList(v);
          break;
        case 'due':
        case 'start': {
          const d = parseImportDate(v, opts.dayFirst);
          if (!d)
            problems.push({
              code: 'bad_date',
              row: rowNo,
              value: v,
              target: m.target === 'due' ? 'Due date' : 'Start date',
            });
          else if (m.target === 'due') r.due = d;
          else r.start = d;
          break;
        }
        case 'id':
          r.ref = v.slice(0, IMPORT_LIMITS.importRef);
          break;
        case 'issue_id':
          r.issueId = v;
          break;
        case 'parent':
          r.parentRef = v;
          break;
        case 'checklist':
          r.checklist = parseChecklistCell(v) ?? [];
          break;
        case 'field':
          if (m.fieldId) r.fields[`field:${m.fieldId}`] = v;
          break;
        case 'new_field':
          r.fields[`new:${m.index}`] = v;
          break;
        case 'relation_blocks_in':
          // "Inward issue link (Blocks)": this task is blocked by v.
          r.blockedBy.push(v);
          break;
        case 'relation_blocks_out':
          break;
        case 'relation_relates':
          r.relatesTo.push(v);
          break;
        case 'archived':
          r.archived = parseYesNo(v) === true;
          break;
        default:
          break;
      }
    }
    if (!r.title) {
      problems.push({ code: 'no_title', row: rowNo });
      skipped++;
      return;
    }
    rows.push(r);
  });
  return { rows, problems, skipped };
}

/** Distinct values of a row field with counts, in first-seen order (steps 4 and 5). */
export function distinctValues(
  rows: readonly ImportRow[],
  pick: (r: ImportRow) => readonly string[] | string | null,
): { value: string; count: number }[] {
  const map = new Map<string, { value: string; count: number }>();
  for (const r of rows) {
    const v = pick(r);
    for (const x of v == null ? [] : typeof v === 'string' ? [v] : v) {
      const key = x.toLowerCase();
      const cur = map.get(key);
      if (cur) cur.count++;
      else map.set(key, { value: x, count: 1 });
    }
  }
  return [...map.values()];
}

/** Rows of one project of a Karyavali JSON file (`projectIndex`), with person ids kept. */
export function rowsFromKaryavaliJson(data: KaryavaliExport, projectIndex: number): ImportRow[] {
  const p = data.projects[projectIndex];
  if (!p) return [];
  const status = new Map((p.columns ?? []).map((c) => [c.id, c]));
  const tags = new Map(Object.entries(p.tags ?? {}));
  const fields = new Map((p.fields ?? []).map((f) => [f.id, f]));
  const byId = new Map(p.tasks.map((t) => [t.id, t]));
  return p.tasks.map((t, i) => {
    const values: Record<string, string> = {};
    for (const [fid, v] of Object.entries(t.fields ?? {})) {
      const f = fields.get(fid);
      if (!f) continue;
      values[`json:${fid}`] =
        f.type === 'select'
          ? (f.options.find((o) => o.id === v)?.name ?? '')
          : typeof v === 'boolean'
            ? v
              ? 'Yes'
              : 'No'
            : String(v);
    }
    const parent = t.parentId ? byId.get(t.parentId) : null;
    return {
      row: i + 1,
      title: t.title,
      notes: t.description ?? '',
      status: status.get(t.columnId)?.name ?? t.status ?? null,
      statusType: status.get(t.columnId)?.category ?? t.statusType ?? null,
      priority: t.priority ?? null,
      tags: (t.tagIds ?? []).map((id) => tags.get(id)?.name).filter((x): x is string => !!x),
      assignees: (t.assigneeIds ?? []).map((id) => data.people?.[id]?.name ?? id),
      assigneeIds: t.assigneeIds ?? [],
      due: t.dueDate ? { date: t.dueDate, time: null } : null,
      start: t.startDate ? { date: t.startDate, time: null } : null,
      ref: (t.shortId ?? t.id).slice(0, IMPORT_LIMITS.importRef),
      issueId: t.id,
      parentRef: parent ? parent.id : null,
      checklist: (t.checklist ?? []).map((c) => ({ text: c.text, done: c.done })),
      fields: values,
      blockedBy: t.blockedBy ?? [],
      relatesTo: t.relatesTo ?? [],
      archived: t.archived,
    };
  });
}

// ---------------------------------------------------------------- payload (upload)

export interface ImportPayloadStatus {
  ref: string;
  /** An existing status of the target project... */
  columnId?: string | null;
  /** ...or a new one. */
  name?: string | null;
  category?: StatusCategory | null;
}

export interface ImportPayloadTag {
  ref: string;
  tagId?: string | null;
  name?: string | null;
  color?: string | null;
}

export interface ImportPayloadField {
  ref: string;
  fieldId?: string | null;
  name?: string | null;
  type?: FieldType | null;
  /** New Select fields: option names in first-seen order. */
  options?: string[] | null;
}

export interface ImportPayloadPerson {
  ref: string;
  personId?: string | null;
  /** Hashed by the server for matching only; never stored (A92). */
  phoneE164?: string | null;
}

export interface ImportPayloadTask {
  row: number;
  title: string;
  notes: string;
  statusRef: string;
  priority: Priority | null;
  tagRefs: string[];
  assigneeRefs: string[];
  /** Floating day of a date-only due / start date, or with `dueTime` a wall-clock time in `timeZone`. */
  dueDate: string | null;
  dueTime?: string | null;
  startDate: string | null;
  startTime?: string | null;
  parentRow: number | null;
  /** Field ref -> value: Select = option name, others = a stored value. */
  fields: Record<string, FieldValue>;
  checklist: { text: string; done: boolean }[];
  importRef: string | null;
  archived: boolean;
}

/** The normalised upload (`imports/{pid}/{importId}.json`, E77). */
export interface ImportPayload {
  format: 'karyavali-import';
  version: 1;
  fileName: string;
  sourceKind: ImportSourceKind;
  /** IANA zone for timed dates (the phone's). */
  timeZone: string;
  target:
    | {
        kind: 'new';
        projectId: string;
        name: string;
        key: string;
        color?: string | null;
        icon?: string | null;
      }
    | { kind: 'existing'; projectId: string };
  /** Matched people join as Members (off: task-only access). Ignored for Personal. */
  addPeopleAsMembers: boolean;
  statuses: ImportPayloadStatus[];
  tags: ImportPayloadTag[];
  fields: ImportPayloadField[];
  people: ImportPayloadPerson[];
  tasks: ImportPayloadTask[];
  relations: { fromRow: number; toRow: number; type: 'blocked_by' | 'relates_to' }[];
  /** Rows skipped on the phone, and the step 6 problems (≤ 100 kept). */
  skipped: number;
  problems: ImportProblem[];
}

/** The person's choices from steps 2–5. */
export interface ImportChoices {
  fileName: string;
  sourceKind: ImportSourceKind;
  timeZone: string;
  target: ImportPayload['target'];
  addPeopleAsMembers: boolean;
  /** Status value (lowercase) -> existing column id, or a new status. */
  statuses: Record<string, { columnId: string } | { name: string; category: StatusCategory }>;
  /** Rows without a status go here (first Not started status, or a new one keyed `''`). */
  defaultStatus: { columnId: string } | { name: string; category: StatusCategory };
  /** Unrecognised priority values (lowercase) -> priority (null = None). */
  priorities: Record<string, Priority | null>;
  /** Tag name (lowercase) -> existing tag id (else a new tag is made). */
  existingTags: Record<string, string>;
  /** Field mapping key (`field:{id}`, `new:{index}`, `json:{id}`) -> existing field or new field. */
  fields: Record<
    string,
    | { fieldId: string; type: FieldType; options?: { id: string; name: string }[] }
    | { name: string; type: FieldType }
  >;
  /** File name (lowercase) -> person id ("Leave unassigned" = absent). */
  people: Record<string, string>;
  /** Extra people resolved by phone on the server (never stored). */
  peopleByPhone?: Record<string, string>;
  /** New tags get these colours in turn. */
  tagColors?: readonly string[];
  /**
   * Step 3 date order for numeric dates in Date fields ("03/04/2026"): day first
   * (3 April) or month first (March 4). Defaults to day first.
   */
  dayFirst?: boolean;
}

const DEFAULT_TAG_COLORS = [
  'blue',
  'green',
  'orange',
  'purple',
  'teal',
  'pink',
  'amber',
  'red',
  'gray',
];

/**
 * Apply the choices to the rows: the upload payload plus the final problem
 * list (parents not in the file, too deep, too many assignees, relations to
 * rows not in the file). Throws nothing; bad values become problems.
 */
export function buildImportPayload(
  rows: readonly ImportRow[],
  choices: ImportChoices,
  readProblems: readonly ImportProblem[] = [],
  readSkipped = 0,
): ImportPayload {
  const problems: ImportProblem[] = [...readProblems];
  const statuses: ImportPayloadStatus[] = [];
  const statusRef = new Map<string, string>();
  const refFor = (choice: ImportChoices['defaultStatus']): string => {
    const key = 'columnId' in choice ? `c:${choice.columnId}` : `n:${choice.name.toLowerCase()}`;
    let ref = statusRef.get(key);
    if (!ref) {
      ref = `s${statuses.length + 1}`;
      statusRef.set(key, ref);
      statuses.push(
        'columnId' in choice
          ? { ref, columnId: choice.columnId }
          : { ref, name: choice.name, category: choice.category },
      );
    }
    return ref;
  };
  const tags: ImportPayloadTag[] = [];
  const tagRef = new Map<string, string>();
  const colors = choices.tagColors?.length ? choices.tagColors : DEFAULT_TAG_COLORS;
  const tagFor = (name: string): string => {
    const key = name.toLowerCase();
    let ref = tagRef.get(key);
    if (!ref) {
      ref = `t${tags.length + 1}`;
      tagRef.set(key, ref);
      const existing = choices.existingTags[key];
      tags.push(
        existing
          ? { ref, tagId: existing }
          : { ref, name: name.slice(0, 30), color: colors[tags.length % colors.length] ?? 'blue' },
      );
    }
    return ref;
  };
  const fields: ImportPayloadField[] = [];
  const fieldRef = new Map<string, string>();
  for (const [key, f] of Object.entries(choices.fields)) {
    const ref = `f${fields.length + 1}`;
    fieldRef.set(key, ref);
    fields.push(
      'fieldId' in f
        ? { ref, fieldId: f.fieldId, type: f.type }
        : { ref, name: f.name, type: f.type, options: [] },
    );
  }
  const people: ImportPayloadPerson[] = [];
  const personRef = new Map<string, string>();
  const personFor = (personId: string): string => {
    let ref = personRef.get(personId);
    if (!ref) {
      ref = `p${people.length + 1}`;
      personRef.set(personId, ref);
      people.push({ ref, personId });
    }
    return ref;
  };
  for (const [name, phone] of Object.entries(choices.peopleByPhone ?? {})) {
    if (choices.people[name]) continue;
    const ref = `p${people.length + 1}`;
    personRef.set(`phone:${name}`, ref);
    people.push({ ref, phoneE164: phone });
  }

  // Rows by ref (ID column, or Jira "Issue id").
  const byRef = new Map<string, ImportRow>();
  for (const r of rows) {
    if (r.ref) byRef.set(r.ref.toLowerCase(), r);
    if (r.issueId) byRef.set(r.issueId.toLowerCase(), r);
  }
  // Parents, capped at 3 levels.
  const parentOf = new Map<number, number | null>();
  for (const r of rows) {
    if (!r.parentRef) {
      parentOf.set(r.row, null);
      continue;
    }
    const p = byRef.get(r.parentRef.toLowerCase());
    if (!p || p.row === r.row) {
      problems.push({ code: 'parent_missing', row: r.row, ref: r.parentRef });
      parentOf.set(r.row, null);
    } else parentOf.set(r.row, p.row);
  }
  const chain = (row: number): number[] => {
    const out: number[] = [];
    let cur = parentOf.get(row) ?? null;
    const seen = new Set<number>([row]);
    while (cur !== null && !seen.has(cur)) {
      out.unshift(cur);
      seen.add(cur);
      cur = parentOf.get(cur) ?? null;
    }
    if (cur !== null) return []; // cycle: top level
    return out;
  };
  const rowById = new Map(rows.map((r) => [r.row, r]));
  for (const r of rows) {
    const ancestors = chain(r.row);
    if (
      ancestors.length === 0 &&
      parentOf.get(r.row) !== null &&
      parentOf.get(r.row) !== undefined
    ) {
      parentOf.set(r.row, null);
      continue;
    }
    if (ancestors.length > IMPORT_LIMITS.maxDepth - 1) {
      const newParent = ancestors[IMPORT_LIMITS.maxDepth - 2] as number;
      const ref = rowById.get(newParent)?.ref ?? String(newParent);
      problems.push({ code: 'too_deep', row: r.row, ref });
      parentOf.set(r.row, newParent);
    }
  }

  const tasks: ImportPayloadTask[] = rows.map((r) => {
    let title = r.title;
    if (title.length > IMPORT_LIMITS.title) {
      title = title.slice(0, IMPORT_LIMITS.title);
      problems.push({ code: 'title_cut', row: r.row });
    }
    let notes = r.notes;
    if (notes.length > IMPORT_LIMITS.notes) {
      notes = notes.slice(0, IMPORT_LIMITS.notes);
      problems.push({ code: 'notes_cut', row: r.row });
    }
    const sChoice = r.status
      ? (choices.statuses[r.status.toLowerCase()] ?? choices.defaultStatus)
      : choices.defaultStatus;
    let priority: Priority | null = null;
    if (r.priority) {
      const known = mapImportPriority(r.priority);
      if (known === 'unknown') {
        const lower = r.priority.trim().toLowerCase();
        const chosen = choices.priorities[lower];
        priority =
          chosen === undefined
            ? (PRIORITIES as readonly string[]).includes(lower)
              ? (lower as Priority)
              : null
            : chosen;
      } else priority = known;
    }
    const assigneeRefs: string[] = [];
    const names = r.assigneeIds?.length ? r.assigneeIds : r.assignees;
    for (const n of names) {
      const pid = r.assigneeIds?.length
        ? (choices.people[n.toLowerCase()] ?? n)
        : choices.people[n.toLowerCase()];
      const ref = pid ? personFor(pid) : personRef.get(`phone:${n.toLowerCase()}`);
      if (ref && !assigneeRefs.includes(ref)) assigneeRefs.push(ref);
    }
    if (assigneeRefs.length > IMPORT_LIMITS.maxAssignees) {
      problems.push({ code: 'too_many_assignees', row: r.row, count: assigneeRefs.length });
      assigneeRefs.length = IMPORT_LIMITS.maxAssignees;
    }
    const values: Record<string, FieldValue> = {};
    for (const [key, raw] of Object.entries(r.fields)) {
      const ref = fieldRef.get(key);
      const f = choices.fields[key];
      if (!ref || !f || !raw.trim()) continue;
      const name = 'name' in f ? f.name : key;
      switch (f.type) {
        case 'text':
          values[ref] = raw
            .replace(/[\r\n]+/g, ' ')
            .trim()
            .slice(0, 500);
          break;
        case 'number': {
          const n = parseImportNumber(raw);
          if (n === null)
            problems.push({ code: 'bad_number', row: r.row, value: raw, field: name });
          else values[ref] = n;
          break;
        }
        case 'date': {
          const d = parseImportDate(raw, choices.dayFirst ?? true);
          if (!d) problems.push({ code: 'bad_date', row: r.row, value: raw, target: name });
          else values[ref] = d.date;
          break;
        }
        case 'yesno': {
          const b = parseYesNo(raw);
          if (b !== null) values[ref] = b;
          break;
        }
        case 'select': {
          values[ref] = raw.trim().slice(0, 30);
          const pf = fields.find((x) => x.ref === ref);
          if (pf && !pf.fieldId) {
            pf.options ??= [];
            if (
              !pf.options.some((o) => o.toLowerCase() === raw.trim().toLowerCase()) &&
              pf.options.length < 20
            )
              pf.options.push(raw.trim().slice(0, 30));
          }
          break;
        }
        default:
          break;
      }
    }
    return {
      row: r.row,
      title,
      notes,
      statusRef: refFor(sChoice),
      priority,
      tagRefs: r.tags.map(tagFor),
      assigneeRefs,
      dueDate: r.due?.date ?? null,
      dueTime: r.due?.time ?? null,
      startDate: r.start?.date ?? null,
      startTime: r.start?.time ?? null,
      parentRow: parentOf.get(r.row) ?? null,
      fields: values,
      checklist: r.checklist.slice(0, 200),
      importRef: r.ref,
      archived: r.archived,
    };
  });

  const relations: ImportPayload['relations'] = [];
  const relKey = new Set<string>();
  for (const r of rows) {
    for (const [list, type] of [
      [r.blockedBy, 'blocked_by'],
      [r.relatesTo, 'relates_to'],
    ] as const) {
      for (const ref of list) {
        const other = byRef.get(ref.toLowerCase());
        if (!other || other.row === r.row) {
          problems.push({ code: 'relation_missing', row: r.row, ref });
          continue;
        }
        const pair = [r.row, other.row].sort((a, b) => a - b).join('-');
        if (relKey.has(pair)) continue;
        relKey.add(pair);
        relations.push({ fromRow: r.row, toRow: other.row, type });
      }
    }
  }

  return {
    format: 'karyavali-import',
    version: 1,
    fileName: choices.fileName,
    sourceKind: choices.sourceKind,
    timeZone: choices.timeZone,
    target: choices.target,
    addPeopleAsMembers: choices.addPeopleAsMembers,
    statuses,
    tags,
    fields,
    people,
    tasks,
    relations,
    skipped: readSkipped,
    problems: problems.slice(0, IMPORT_LIMITS.maxProblems),
  };
}

/** Step 6 summary card counts. */
export function importSummary(p: ImportPayload) {
  return {
    tasks: p.tasks.filter((t) => t.parentRow === null).length,
    subtasks: p.tasks.filter((t) => t.parentRow !== null).length,
    newStatuses: p.statuses.filter((s) => !s.columnId).length,
    newTags: p.tags.filter((t) => !t.tagId).length,
    newFields: p.fields.filter((f) => !f.fieldId).length,
    relations: p.relations.length,
    peopleAssigned: p.people.length,
    problems: p.problems.length,
  };
}

const isStr = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max;

/**
 * Server check of an upload (shape and limits). Returns an error string or
 * null; the Function stops the import with it (never trusts the phone).
 */
export function validateImportPayload(p: unknown): string | null {
  const x = p as Partial<ImportPayload> | null;
  if (!x || x.format !== 'karyavali-import' || x.version !== 1) return 'format';
  if (typeof x.fileName !== 'string' || x.fileName.length > 200) return 'fileName';
  if (!x.target || (x.target.kind !== 'new' && x.target.kind !== 'existing')) return 'target';
  if (!isStr(x.target.projectId, 128) || !/^[A-Za-z0-9_-]+$/.test(x.target.projectId))
    return 'target.projectId';
  if (x.target.kind === 'new') {
    if (!isStr(x.target.name, 40)) return 'target.name';
    if (typeof x.target.key !== 'string' || !/^[A-Z][A-Z0-9]{1,4}$/.test(x.target.key))
      return 'target.key';
  }
  for (const k of ['statuses', 'tags', 'fields', 'people', 'tasks', 'relations'] as const)
    if (!Array.isArray(x[k])) return k;
  const tasks = x.tasks as ImportPayloadTask[];
  if (tasks.length === 0) return 'tasks.empty';
  if (tasks.length > IMPORT_LIMITS.maxTasks) return 'tasks.too_many';
  if ((x.statuses as unknown[]).length > 30 + IMPORT_LIMITS.maxNewStatuses) return 'statuses';
  if (
    (x.statuses as ImportPayloadStatus[]).filter((s) => !s.columnId).length >
    IMPORT_LIMITS.maxNewStatuses
  )
    return 'statuses.new';
  if (
    (x.fields as ImportPayloadField[]).some(
      (f) => !f.fieldId && (!isStr(f.name, 24) || !isFieldType(f.type)),
    )
  )
    return 'fields';
  const statusRefs = new Set((x.statuses as ImportPayloadStatus[]).map((s) => s.ref));
  const rows = new Set<number>();
  for (const t of tasks) {
    if (!Number.isInteger(t.row) || t.row < 1 || rows.has(t.row)) return 'tasks.row';
    rows.add(t.row);
    if (!isStr(t.title, IMPORT_LIMITS.title)) return 'tasks.title';
    if (typeof t.notes !== 'string' || t.notes.length > IMPORT_LIMITS.notes) return 'tasks.notes';
    if (!statusRefs.has(t.statusRef)) return 'tasks.statusRef';
    if (t.priority !== null && !(PRIORITIES as readonly unknown[]).includes(t.priority))
      return 'tasks.priority';
    if (t.dueDate !== null && !isYmdKey(t.dueDate)) return 'tasks.dueDate';
    if (t.startDate !== null && !isYmdKey(t.startDate)) return 'tasks.startDate';
    if (!Array.isArray(t.assigneeRefs) || t.assigneeRefs.length > IMPORT_LIMITS.maxAssignees)
      return 'tasks.assignees';
    if (!Array.isArray(t.tagRefs) || t.tagRefs.length > 50) return 'tasks.tags';
    if (!Array.isArray(t.checklist) || t.checklist.length > 200) return 'tasks.checklist';
    if (
      t.importRef !== null &&
      (typeof t.importRef !== 'string' || t.importRef.length > IMPORT_LIMITS.importRef)
    )
      return 'tasks.importRef';
  }
  for (const t of tasks)
    if (t.parentRow !== null && !rows.has(t.parentRow)) return 'tasks.parentRow';
  return null;
}

// ---------------------------------------------------------------- job docs

export const IMPORT_STATES = ['queued', 'running', 'done', 'stopped'] as const;
export type ImportState = (typeof IMPORT_STATES)[number];

/** people/{pid}/imports/{importId} (E77). The app creates it `queued`; the Function does the rest. */
export interface ImportJob<TS = unknown> {
  state: ImportState;
  fileName: string;
  /** The target project (new or existing) and its name for P11 rows. */
  projectId: string;
  projectName: string;
  /** Tasks in the upload. */
  total: number;
  /** Tasks written so far ("Importing… {n} of {m}"). */
  written: number;
  /** Rows skipped on the phone. */
  skipped: number;
  problems: ImportProblem[];
  createdAt: TS;
  updatedAt: TS;
  /** Server-only. */
  startedAt?: TS | null;
  finishedAt?: TS | null;
  /** Why it stopped (server code, e.g. `invalid_payload`, `not_owner`, `busy`, `failed`). */
  stopCode?: string | null;
  attempts?: number;
  numberStart?: number | null;
  runEventId?: string | null;
}

/** Storage path of the upload. */
export function importUploadPath(personId: string, importId: string): string {
  return `imports/${personId}/${importId}.json`;
}

/** Deterministic id of an imported task (a retry resumes without duplicates). */
export function importTaskId(importId: string, row: number): string {
  return `imp_${importId}_${row}`;
}

/** The job doc the app creates after the upload (P13 "Import {n} tasks"). */
export function buildImportJob<TS = ServerTimeMarker>(
  payload: ImportPayload,
  projectName: string,
  now?: TS,
): ImportJob<TS> {
  const t = serverTimeOr(now);
  return {
    state: 'queued',
    fileName: payload.fileName,
    projectId: payload.target.projectId,
    projectName,
    total: payload.tasks.length,
    written: 0,
    skipped: payload.skipped,
    problems: payload.problems.slice(0, IMPORT_LIMITS.maxProblems),
    createdAt: t,
    updatedAt: t,
  };
}

/** "Try again" on a stopped import (continues where it stopped). */
export function retryImportJob<TS = ServerTimeMarker>(
  now?: TS,
): { state: 'queued'; updatedAt: TS } {
  return { state: 'queued', updatedAt: serverTimeOr(now) };
}

/** Is an import of this person running (one at a time, A92)? */
export function hasRunningImport(jobs: readonly Pick<ImportJob, 'state'>[]): boolean {
  return jobs.some((j) => j.state === 'queued' || j.state === 'running');
}

export const IMPORT_QUERIES = {
  /** P11 rows: newest first (show running, and done / stopped for 7 days). */
  mine: {
    collection: 'people/{pid}/imports',
    where: [],
    orderBy: [['createdAt', 'desc']],
    limit: 5,
  },
} as const;

// ---------------------------------------------------------------- export

export const EXPORT_LIMITS = {
  perDay: 10,
  urlMinutes: 15,
} as const;

export const EXPORT_FORMATS = ['csv', 'json'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ExportScope = 'project' | 'all' | 'tasks';

/** Request of the `exportData` callable (E79). */
export interface ExportRequest {
  /** `tasks`: exactly these tasks, of any projects (KD-64). */
  scope: ExportScope;
  projectId?: string | null;
  /** Scope `tasks`: any number. One the caller can't see, or that is gone, refuses the call. */
  tasks?: TaskSource[];
  format: ExportFormat;
  includeArchived: boolean;
  /** JSON only: comments and History. */
  includeActivity: boolean;
  /** "Try again" within 15 minutes: reuse this export's file (not counted again). */
  retryExportId?: string | null;
  /** The phone's zone (file date, times in CSV, daily count). */
  timeZone?: string | null;
}

export interface ExportResult {
  exportId: string;
  fileName: string;
  /** Storage path (`exports/{pid}/{exportId}.{ext}`); readable by its owner. */
  path: string;
  size: number;
  /** Signed download URL, valid 15 minutes; null when signing isn't available (use `path`). */
  url: string | null;
  expiresAtMs: number;
  /** Exports made today, this one included. */
  countToday: number;
  reused: boolean;
}

export const EXPORT_ERROR_CODES = [
  'daily_limit',
  'not_member',
  'not_found',
  'expired',
  'invalid',
  'no_access',
] as const;
export type ExportErrorCode = (typeof EXPORT_ERROR_CODES)[number];

/** people/{pid}/exports/{exportId}: server record of a ready file (retry reuse). Owner reads. */
export interface ExportRecord<TS = unknown> {
  path: string;
  fileName: string;
  size: number;
  format: ExportFormat;
  scope: ExportScope;
  projectId: string | null;
  createdAt: TS;
  expiresAtMs: number;
}

/** P12 file names: "{KEY}-{yyyy-mm-dd}.csv|.json"; everything, and tasks of several projects, "karyavali-{date}.zip|.json". */
export function exportFileName(
  scope: 'project' | 'all',
  format: ExportFormat,
  dateKey: string,
  key?: string | null,
): string {
  if (scope === 'project') return `${key || 'project'}-${dateKey}.${format}`;
  return `karyavali-${dateKey}.${format === 'csv' ? 'zip' : 'json'}`;
}

/** CSV columns in fixed order (12B.13), then one per field. */
export const EXPORT_CSV_COLUMNS = [
  'ID',
  'Title',
  'Status',
  'Status type',
  'Priority',
  'Tags',
  'Assignees',
  'Creator',
  'Due date',
  'Start date',
  'Parent ID',
  'Checklist',
  'Time spent (minutes)',
  'Notes',
  'Created',
  'Updated',
  'Archived',
] as const;

/** Columns that hold names (the app rewrites them with phone names before sharing). */
export const EXPORT_NAME_COLUMNS = ['Assignees', 'Creator'] as const;

export const STATUS_TYPE_LABEL: Readonly<Record<StatusCategory, string>> = {
  open: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
};

/** Karyavali JSON (E79): `{format: 'karyavali', version: 1, exportedAt, people, projects}`. */
export interface KaryavaliExport {
  format: 'karyavali';
  version: number;
  exportedAt: string;
  /** Opaque person ids -> profile names (never phone numbers). */
  people: Record<string, { name: string | null }>;
  projects: KaryavaliExportProject[];
}

export interface KaryavaliExportProject {
  id: string;
  name: string;
  key: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  archived: boolean;
  defaultCompletionMode: 'any' | 'all';
  columns: { id: string; name: string; category: StatusCategory }[];
  tags: Record<string, { name: string; color: string }>;
  fields: { id: string; name: string; type: FieldType; options: { id: string; name: string }[] }[];
  /** Owner exports only. */
  rules?: {
    name: string;
    enabled: boolean;
    trigger: unknown;
    conditions: unknown[];
    actions: unknown[];
  }[];
  tasks: KaryavaliExportTask[];
}

export interface KaryavaliExportTask {
  id: string;
  shortId: string | null;
  title: string;
  description: string;
  columnId: string;
  status: string | null;
  statusType: StatusCategory | null;
  priority: Priority | null;
  tagIds: string[];
  assigneeIds: string[];
  creatorId: string | null;
  dueDate: string | null;
  dueAt: string | null;
  startDate: string | null;
  startAt: string | null;
  parentId: string | null;
  checklist: { text: string; done: boolean }[];
  fields: Record<string, FieldValue>;
  timeLoggedMinutes: number;
  timeLogs?: { personId: string; minutes: number; workDate: string; note: string | null }[];
  archived: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  blockedBy?: string[];
  relatesTo?: string[];
  attachments?: string[];
  comments?: {
    authorId: string;
    body: string;
    createdAt: string | null;
    parentCommentId: string | null;
  }[];
  history?: {
    at: string | null;
    actorId: string | null;
    actorKind: string;
    type: string;
    field: string | null;
    old: unknown;
    new: unknown;
    meta: unknown;
  }[];
}

/** A CSV text cell with the formula guard (re-exported for the server's export writer). */
export const exportCell = guardCell;
