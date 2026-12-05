/**
 * Custom fields (M4, B17; ux-spec 12B.2–12B.6, E63–E70, A71–A75).
 *
 * Definitions live on the project: `projects/{p}.fieldDefs[fieldId]`
 * (`FieldDef`), written by the Owner only. Values live on the task:
 * `tasks/{t}.fields[fieldId]` (`FieldValue`), written by Owners and Members
 * (Viewers and task-only assignees read them in T3 through `projectCards`).
 *
 * - Five types: text, number, date, select, yesno. A field's type never
 *   changes (rules + an onProjectWrite backstop restore it).
 * - Up to 10 live fields per project, 20 options per Select field.
 * - Delete is a soft delete (`deletedAt`): onProjectWrite clears the values
 *   from every task (History `field_deleted` per task, bulk origin) and
 *   pauses rules that use it. Deleting an option does the same for tasks that
 *   had it (`field_option_deleted`).
 * - Renames write no task History (names are labels; History entries carry a
 *   name snapshot in meta).
 * - Never shown on cards or rows (D12); Linked tasks never carry fields.
 *
 * Writes: `addFieldDef`, `renameFieldDef`, `setFieldDefOptions`, `moveFieldDef`,
 * `deleteFieldDef` (project patches, Owner) and `setTaskField` /
 * `clearTaskField` (task patches, editors).
 */
import { stampPatch, serverTimeOr, type Patch, type ServerTimeMarker } from './contracts';
import { keyBetween } from './ordering';
import { isYmdKey } from './dates';
import {
  FIELD_TYPES,
  type FieldDef,
  type FieldOption,
  type FieldType,
  type FieldValue,
  type PersonId,
  type Role,
} from './types';
import { ContractError, ensure, type ValidationCode } from './validation';

export const FIELD_LIMITS = {
  /** Live fields per project (A73). */
  maxFields: 10,
  /** Entries in `fieldDefs` including deleted ones (rules cap the map). */
  maxFieldDefEntries: 40,
  fieldName: 24,
  maxOptions: 20,
  optionName: 30,
  textValue: 500,
  /** Number values: up to 15 digits and 4 decimal places. */
  numberDigits: 15,
  numberDecimals: 4,
} as const;

/** Built-in names a field can't take (12B.2, ignoring case). */
export const RESERVED_FIELD_NAMES = [
  'Title',
  'Notes',
  'Status',
  'Priority',
  'Tags',
  'Assignees',
  'Due date',
  'Start date',
  'Time spent',
  'Creator',
  'ID',
] as const;

/** Lucide icon of each type (J18 rows, T3 rows). */
export const FIELD_TYPE_ICON: Readonly<Record<FieldType, string>> = {
  text: 'type',
  number: 'hash',
  date: 'calendar-days',
  select: 'circle-dot',
  yesno: 'toggle-left',
};

/** Type labels (J18 trailing label, J19). Select adds " · {n} options" in the app. */
export const FIELD_TYPE_LABEL: Readonly<Record<FieldType, string>> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
  select: 'Select',
  yesno: 'Yes or no',
};

/** History / rules key of a custom field (`field: 'custom:{fieldId}'`, E67). */
export function customFieldKey(fieldId: string): string {
  return `custom:${fieldId}`;
}

/** The field id of a `custom:{id}` key, else null. */
export function fieldIdOfKey(key: unknown): string | null {
  return typeof key === 'string' && key.startsWith('custom:') && key.length > 7
    ? key.slice(7)
    : null;
}

export function isFieldType(v: unknown): v is FieldType {
  return (FIELD_TYPES as readonly unknown[]).includes(v);
}

const fold = (s: string): string => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

type FieldDefMap<TS = unknown> = Record<string, FieldDef<TS>> | null | undefined;

/** Live (not deleted) definitions as `[id, def]`, in J18 order. */
export function liveFieldDefs<TS>(defs: FieldDefMap<TS>): [string, FieldDef<TS>][] {
  return Object.entries(defs ?? {})
    .filter(([, d]) => d && d.deletedAt == null && isFieldType(d.type))
    .sort(([ia, a], [ib, b]) =>
      a.order < b.order ? -1 : a.order > b.order ? 1 : ia < ib ? -1 : ia > ib ? 1 : 0,
    );
}

/** The live definition of a field, or null (deleted or unknown). */
export function liveFieldDef<TS>(defs: FieldDefMap<TS>, fieldId: string): FieldDef<TS> | null {
  const d = defs?.[fieldId];
  return d && d.deletedAt == null && isFieldType(d.type) ? d : null;
}

/** Can another field be added (10 live max)? */
export function canAddField(defs: FieldDefMap): boolean {
  return liveFieldDefs(defs).length < FIELD_LIMITS.maxFields;
}

/**
 * Field name (12B.4): 1–24 characters, unique among live fields ignoring case
 * and accents, not a built-in name. Codes: required, too_long, duplicate
 * ("There's already a field called…"), reserved ("Karyavali already uses…").
 */
export function validateFieldName(
  name: unknown,
  defs: FieldDefMap,
  exceptFieldId?: string,
): 'required' | 'too_long' | 'duplicate' | 'reserved' | null {
  if (typeof name !== 'string' || name.trim().length === 0) return 'required';
  const t = name.trim();
  if (t.length > FIELD_LIMITS.fieldName) return 'too_long';
  if (RESERVED_FIELD_NAMES.some((r) => fold(r) === fold(t))) return 'reserved';
  if (liveFieldDefs(defs).some(([id, d]) => id !== exceptFieldId && fold(d.name) === fold(t)))
    return 'duplicate';
  return null;
}

/**
 * Select options (12B.4): 1–20, each name 1–30 characters, unique in the
 * field ignoring case, unique ids. Codes: required ("Add at least one
 * option."), empty_option ("Each option needs a name."), duplicate, too_many,
 * too_long, invalid.
 */
export function validateFieldOptions(
  options: readonly FieldOption[],
): 'required' | 'empty_option' | 'duplicate' | 'too_many' | 'too_long' | 'invalid' | null {
  const list: readonly FieldOption[] = Array.isArray(options) ? options : [];
  if (list.length === 0) return 'required';
  if (list.length > FIELD_LIMITS.maxOptions) return 'too_many';
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const o of list) {
    if (typeof o !== 'object' || typeof o.id !== 'string' || !o.id || ids.has(o.id))
      return 'invalid';
    ids.add(o.id);
    if (typeof o.name !== 'string' || o.name.trim().length === 0) return 'empty_option';
    if (o.name.trim().length > FIELD_LIMITS.optionName) return 'too_long';
    const key = fold(o.name);
    if (names.has(key)) return 'duplicate';
    names.add(key);
  }
  return null;
}

/** Options of a def (Select), defensively. */
export function fieldOptions(
  def: Pick<FieldDef<unknown>, 'type' | 'options'> | null,
): FieldOption[] {
  if (!def || def.type !== 'select' || !Array.isArray(def.options)) return [];
  return def.options.filter((o) => o && typeof o.id === 'string');
}

type ProjectFields = { fieldDefs?: FieldDefMap };

function nameErrorToCode(code: ReturnType<typeof validateFieldName>): ValidationCode | null {
  if (code === null) return null;
  if (code === 'duplicate') return 'duplicate_id';
  if (code === 'reserved') return 'not_allowed';
  return code;
}

function optionsErrorToCode(code: ReturnType<typeof validateFieldOptions>): ValidationCode | null {
  if (code === null) return null;
  if (code === 'empty_option') return 'required';
  if (code === 'duplicate') return 'duplicate_id';
  return code;
}

function cleanOptions(options: readonly FieldOption[]): FieldOption[] {
  return options.map((o) => ({ id: o.id, name: o.name.trim() }));
}

/**
 * J19 "Add": a new field at the end of the J18 list. `fieldId` is
 * client-generated and never reused. Throws ContractError (`too_many` at 10).
 */
export function addFieldDef<TS = ServerTimeMarker>(
  project: ProjectFields,
  input: { fieldId: string; name: string; type: FieldType; options?: readonly FieldOption[] },
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const t = serverTimeOr(now);
  if (!input.fieldId || !/^[A-Za-z0-9_-]{1,64}$/.test(input.fieldId))
    throw new ContractError('invalid', 'fieldId');
  if (project.fieldDefs?.[input.fieldId]) throw new ContractError('duplicate_id', 'fieldId');
  if (!canAddField(project.fieldDefs)) throw new ContractError('too_many', 'fieldDefs');
  if (Object.keys(project.fieldDefs ?? {}).length >= FIELD_LIMITS.maxFieldDefEntries)
    throw new ContractError('too_many', 'fieldDefs');
  if (!isFieldType(input.type)) throw new ContractError('invalid', 'type');
  ensure(nameErrorToCode(validateFieldName(input.name, project.fieldDefs)), 'name');
  let options: FieldOption[] = [];
  if (input.type === 'select') {
    ensure(optionsErrorToCode(validateFieldOptions(input.options ?? [])), 'options');
    options = cleanOptions(input.options ?? []);
  }
  const live = liveFieldDefs(project.fieldDefs);
  const last = live[live.length - 1]?.[1].order ?? null;
  const def: FieldDef<TS> = {
    name: input.name.trim(),
    type: input.type,
    options,
    order: keyBetween(last, null),
    createdAt: t,
    deletedAt: null,
  };
  return stampPatch(actorId, t, { [`fieldDefs.${input.fieldId}`]: def });
}

function requireLive(project: ProjectFields, fieldId: string): FieldDef<unknown> {
  const def = liveFieldDef(project.fieldDefs, fieldId);
  if (!def) throw new ContractError('deleted', 'fieldId');
  return def;
}

/** Rename a field (no task History; applies everywhere at once). */
export function renameFieldDef<TS = ServerTimeMarker>(
  project: ProjectFields,
  fieldId: string,
  name: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  requireLive(project, fieldId);
  ensure(nameErrorToCode(validateFieldName(name, project.fieldDefs, fieldId)), 'name');
  return stampPatch(actorId, serverTimeOr(now), { [`fieldDefs.${fieldId}.name`]: name.trim() });
}

/**
 * Replace a Select field's options (add, rename, reorder, delete). Removed
 * options are cleared from tasks by onProjectWrite (History per task, and
 * rules that use them pause). Use `optionUsage` for the delete alert first.
 */
export function setFieldDefOptions<TS = ServerTimeMarker>(
  project: ProjectFields,
  fieldId: string,
  options: readonly FieldOption[],
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  const def = requireLive(project, fieldId);
  if (def.type !== 'select') throw new ContractError('not_allowed', 'options');
  ensure(optionsErrorToCode(validateFieldOptions(options)), 'options');
  return stampPatch(actorId, serverTimeOr(now), {
    [`fieldDefs.${fieldId}.options`]: cleanOptions(options),
  });
}

/** Move a field before/after its neighbours (drag or "Move up" / "Move down"). */
export function moveFieldDef<TS = ServerTimeMarker>(
  project: ProjectFields,
  fieldId: string,
  toIndex: number,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  requireLive(project, fieldId);
  const others = liveFieldDefs(project.fieldDefs).filter(([id]) => id !== fieldId);
  const i = Math.max(0, Math.min(others.length, Math.trunc(toIndex)));
  const before = others[i - 1]?.[1].order ?? null;
  const after = others[i]?.[1].order ?? null;
  return stampPatch(actorId, serverTimeOr(now), {
    [`fieldDefs.${fieldId}.order`]: keyBetween(before, after),
  });
}

/** Delete a field (soft). The values go from every task (server, with History). */
export function deleteFieldDef<TS = ServerTimeMarker>(
  project: ProjectFields,
  fieldId: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  requireLive(project, fieldId);
  const t = serverTimeOr(now);
  return stampPatch(actorId, t, { [`fieldDefs.${fieldId}.deletedAt`]: t });
}

// ---------------------------------------------------------------- values

/** Number of significant digits before / after the point. */
function numberShapeOk(n: number): boolean {
  if (!Number.isFinite(n)) return false;
  const [int = '', frac = ''] = Math.abs(n).toFixed(FIELD_LIMITS.numberDecimals).split('.');
  const intDigits = int.replace(/^0+/, '').length;
  const fracDigits = frac.replace(/0+$/, '').length;
  return intDigits + fracDigits <= FIELD_LIMITS.numberDigits;
}

/** Round to 4 decimal places (the client rounds before writing, E64). */
export function roundFieldNumber(n: number): number {
  const f = 10 ** FIELD_LIMITS.numberDecimals;
  return Math.round(n * f) / f;
}

/**
 * Is `value` a valid stored value for this def? (E64; the onTaskWrite
 * backstop drops values that are not.) Empty values are not stored at all.
 */
export function isValidFieldValue(
  def: Pick<FieldDef<unknown>, 'type' | 'options'>,
  value: unknown,
): value is FieldValue {
  switch (def.type) {
    case 'text':
      return (
        typeof value === 'string' &&
        value.trim().length > 0 &&
        value.length <= FIELD_LIMITS.textValue &&
        !/[\r\n]/.test(value)
      );
    case 'number':
      return typeof value === 'number' && numberShapeOk(value);
    case 'date':
      return isYmdKey(value);
    case 'select':
      return typeof value === 'string' && fieldOptions(def).some((o) => o.id === value);
    case 'yesno':
      return typeof value === 'boolean';
    default:
      return false;
  }
}

/**
 * Parse what a person typed into a stored value: trims text, reads numbers
 * ("1,250.5" and "1250,5" are not guessed: use `.` as the decimal point in
 * `raw`, the app converts from the phone's format first). Returns
 * `{ value }`, `{ value: null }` for "clear", or `{ error }`.
 */
export function parseFieldInput(
  def: Pick<FieldDef<unknown>, 'type' | 'options'>,
  raw: unknown,
): { value: FieldValue | null } | { error: 'invalid' | 'too_long' | 'number' } {
  if (raw === null || raw === undefined || raw === '')
    return { value: def.type === 'yesno' ? false : null };
  switch (def.type) {
    case 'text': {
      if (typeof raw !== 'string') return { error: 'invalid' };
      const t = raw.replace(/[\r\n]+/g, ' ').trim();
      if (!t) return { value: null };
      return t.length > FIELD_LIMITS.textValue ? { error: 'too_long' } : { value: t };
    }
    case 'number': {
      const n =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string'
            ? Number(raw.replace(/[\s,_]/g, ''))
            : NaN;
      if (typeof raw === 'string' && !/^\s*[-+]?[\d,_\s]*\.?\d*\s*$/.test(raw))
        return { error: 'number' };
      if (!Number.isFinite(n)) return { error: 'number' };
      const r = roundFieldNumber(n);
      return numberShapeOk(r) ? { value: r } : { error: 'number' };
    }
    case 'date':
      return isYmdKey(raw) ? { value: raw } : { error: 'invalid' };
    case 'select':
      return typeof raw === 'string' && fieldOptions(def).some((o) => o.id === raw)
        ? { value: raw }
        : { error: 'invalid' };
    case 'yesno':
      return typeof raw === 'boolean' ? { value: raw } : { error: 'invalid' };
    default:
      return { error: 'invalid' };
  }
}

/** Fields a role may set on a task (12B.1): Owner and Member; everyone else reads. */
export function canSetFieldValues(role: Role | null | undefined): boolean {
  return role === 'owner' || role === 'member';
}

/**
 * Set one field value on a task (T3 row, Table cell). Yes or no "off" is
 * stored as `false`; clearing other types removes the key (use
 * `clearTaskField`). The app passes `deleteSentinel` = `deleteField()` from
 * the Firestore SDK for clears.
 */
export function setTaskField<TS = ServerTimeMarker>(
  project: ProjectFields,
  fieldId: string,
  value: FieldValue | null,
  actorId: PersonId,
  deleteSentinel: unknown,
  now?: TS,
): Patch<TS> {
  const def = requireLive(project, fieldId);
  if (value === null)
    return stampPatch(actorId, serverTimeOr(now), { [`fields.${fieldId}`]: deleteSentinel });
  if (!isValidFieldValue(def, value)) throw new ContractError('invalid', `fields.${fieldId}`);
  return stampPatch(actorId, serverTimeOr(now), { [`fields.${fieldId}`]: value });
}

/** Clear a field on a task. */
export function clearTaskField<TS = ServerTimeMarker>(
  project: ProjectFields,
  fieldId: string,
  actorId: PersonId,
  deleteSentinel: unknown,
  now?: TS,
): Patch<TS> {
  return setTaskField(project, fieldId, null, actorId, deleteSentinel, now);
}

/** Is the value empty (absent; Yes or no is never empty, absent = No)? */
export function isFieldEmpty(def: Pick<FieldDef<unknown>, 'type'>, value: unknown): boolean {
  if (def.type === 'yesno') return false;
  return value === undefined || value === null || value === '';
}

/**
 * A plain label for a value (History meta snapshots, export, search).
 * Numbers use `.` and no grouping (the app formats for the reader from the
 * raw value); dates stay `YYYY-MM-DD`; Select shows the option name; Yes or
 * no "Yes"/"No". Empty → null.
 */
export function fieldValueLabel(
  def: Pick<FieldDef<unknown>, 'type' | 'options'>,
  value: unknown,
): string | null {
  if (def.type === 'yesno') return value === true ? 'Yes' : 'No';
  if (value === undefined || value === null || value === '') return null;
  switch (def.type) {
    case 'text':
      return typeof value === 'string' ? value : null;
    case 'number':
      return typeof value === 'number' ? String(roundFieldNumber(value)) : null;
    case 'date':
      return typeof value === 'string' ? value : null;
    case 'select':
      return fieldOptions(def).find((o) => o.id === value)?.name ?? null;
    default:
      return null;
  }
}

/** Text values and Select option names of a task, for the on-device search index (E70). */
export function searchableFieldText(
  defs: FieldDefMap,
  values: Record<string, unknown> | null | undefined,
): string[] {
  const out: string[] = [];
  for (const [id, def] of liveFieldDefs(defs)) {
    if (def.type !== 'text' && def.type !== 'select') continue;
    const label = fieldValueLabel(def, values?.[id]);
    if (label) out.push(label);
  }
  return out;
}

/**
 * Values that should go (backstop, E64): keys whose def is deleted or
 * unknown, or whose value doesn't fit the def. Returns the ids to delete.
 */
export function invalidFieldKeys(
  defs: FieldDefMap,
  values: Record<string, unknown> | null | undefined,
): string[] {
  const out: string[] = [];
  for (const [id, v] of Object.entries(values ?? {})) {
    const def = liveFieldDef(defs, id);
    if (!def || !isValidFieldValue(def, v)) out.push(id);
  }
  return out;
}

/** How many of these tasks have a value in the field / that option (J18 / J19 delete alerts). */
export function fieldUsage(
  tasks: readonly { fields?: Record<string, unknown> | null }[],
  fieldId: string,
  optionId?: string,
): number {
  return tasks.filter((t) => {
    const v = t.fields?.[fieldId];
    return optionId === undefined ? v !== undefined && v !== null : v === optionId;
  }).length;
}

/**
 * Field values carried to another project (E68: Move, Copy, Templates): by
 * name ignoring case and accents, same type; Select options by name. Values
 * with no matching field or option are dropped and their field names
 * reported (T19 / T16 lines).
 */
export function mapFieldsByName(
  values: Record<string, unknown> | null | undefined,
  fromDefs: FieldDefMap,
  toDefs: FieldDefMap,
): { fields: Record<string, FieldValue>; droppedFieldNames: string[] } {
  const fields: Record<string, FieldValue> = {};
  const dropped: string[] = [];
  const targets = liveFieldDefs(toDefs);
  for (const [id, v] of Object.entries(values ?? {})) {
    const from = fromDefs?.[id];
    if (!from || !isFieldType(from.type)) continue;
    if (v === undefined || v === null) continue;
    const match = targets.find(([, d]) => d.type === from.type && fold(d.name) === fold(from.name));
    if (!match) {
      dropped.push(from.name);
      continue;
    }
    const [toId, toDef] = match;
    if (from.type === 'select') {
      const name = fieldOptions(from).find((o) => o.id === v)?.name;
      const opt = name ? fieldOptions(toDef).find((o) => fold(o.name) === fold(name)) : undefined;
      if (!opt) {
        dropped.push(from.name);
        continue;
      }
      fields[toId] = opt.id;
    } else if (isValidFieldValue(toDef, v)) fields[toId] = v;
  }
  return { fields, droppedFieldNames: [...new Set(dropped)] };
}

/** Field names of the source that the target lacks (T19 / T16 footnotes), for values that are set. */
export function droppedFieldNames(
  values: Record<string, unknown> | null | undefined,
  fromDefs: FieldDefMap,
  toDefs: FieldDefMap,
): string[] {
  return mapFieldsByName(values, fromDefs, toDefs).droppedFieldNames;
}

/** Live defs only (the projectCards projection, E65). */
export function liveFieldDefMap<TS>(defs: FieldDefMap<TS>): Record<string, FieldDef<TS>> {
  return Object.fromEntries(liveFieldDefs(defs));
}

// ---------------------------------------------------------------- filters (E69)

/** Saved filter criterion for one field (`query.fields[fieldId]`), all client-side. */
export type FieldFilterCriterion =
  | { kind: 'options'; optionIds: string[]; empty?: boolean }
  | { kind: 'yesno'; value: boolean }
  | { kind: 'presence'; has: boolean }
  | { kind: 'date'; when: 'before_today' | 'today' | 'this_week' | 'later' | 'empty' };

/**
 * Does a task match a field criterion? Unknown fields or options are ignored
 * (match), as a saved filter keeps working after a delete (12B.6). Linked
 * tasks never match (no fields). `todayKey` / `weekEndKey` are `YYYY-MM-DD`.
 */
export function matchesFieldFilter(
  task: { kind?: string; fields?: Record<string, unknown> | null },
  defs: FieldDefMap,
  fieldId: string,
  c: FieldFilterCriterion,
  today: { todayKey: string; weekEndKey: string },
): boolean {
  const def = liveFieldDef(defs, fieldId);
  if (!def) return true;
  if (task.kind === 'mirror') return false;
  const v = task.fields?.[fieldId];
  switch (c.kind) {
    case 'options': {
      const known = c.optionIds.filter((id) => fieldOptions(def).some((o) => o.id === id));
      if (known.length === 0 && !c.empty) return true;
      return (
        (typeof v === 'string' && known.includes(v)) ||
        (!!c.empty && (v === undefined || v === null))
      );
    }
    case 'yesno':
      return (v === true) === c.value;
    case 'presence':
      return (v !== undefined && v !== null) === c.has;
    case 'date': {
      if (c.when === 'empty') return v === undefined || v === null;
      if (typeof v !== 'string') return false;
      if (c.when === 'before_today') return v < today.todayKey;
      if (c.when === 'today') return v === today.todayKey;
      if (c.when === 'this_week') return v >= today.todayKey && v <= today.weekEndKey;
      return v > today.weekEndKey;
    }
    default:
      return true;
  }
}

/**
 * Sort key for Number, Date and Select fields (Select by option order).
 * Empty values return null: sort them last in both directions.
 */
export function fieldSortValue(
  def: Pick<FieldDef<unknown>, 'type' | 'options'>,
  value: unknown,
): number | string | null {
  if (value === undefined || value === null) return null;
  if (def.type === 'number') return typeof value === 'number' ? value : null;
  if (def.type === 'date') return typeof value === 'string' ? value : null;
  if (def.type === 'select') {
    const i = fieldOptions(def).findIndex((o) => o.id === value);
    return i >= 0 ? i : null;
  }
  return null;
}

/** Fields that can sort (Number, Date, Select) and group / lanes (Select). */
export const SORTABLE_FIELD_TYPES: readonly FieldType[] = ['number', 'date', 'select'];
export const GROUPABLE_FIELD_TYPES: readonly FieldType[] = ['select'];
