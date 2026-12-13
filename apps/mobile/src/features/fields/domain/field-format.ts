/**
 * Custom fields on the phone (ux-spec 12B.2–12B.6): type icons, values formatted for the reader
 * (numbers in the phone's format, dates as "Fri 5 Dec"), typed input read back into stored values,
 * and the J19 draft (name, type, options) with its inline errors. Pure, unit-tested.
 */
import {
  CalendarDays,
  CircleDot,
  Hash,
  ToggleLeft,
  Type,
  type LucideIcon,
} from 'lucide-react-native';

import {
  fieldOptions,
  liveFieldDefs,
  parseFieldInput,
  validateFieldName,
  validateFieldOptions,
  type FieldDef,
  type FieldOption,
  type FieldType,
  type FieldValue,
} from '@karyavali/shared';

import { localDayKey } from '@/data/dates';
import { fmt } from '@/i18n';

import { FS } from '../strings';

export type FieldDefs = Record<string, FieldDef<unknown>> | null | undefined;
export type LiveField = { id: string; def: FieldDef<unknown> };

/** Live fields in J18 order, as `{ id, def }`. */
export function liveFields(defs: FieldDefs): LiveField[] {
  return liveFieldDefs(defs).map(([id, def]) => ({ id, def }));
}

const ICONS: Record<FieldType, LucideIcon> = {
  text: Type,
  number: Hash,
  date: CalendarDays,
  select: CircleDot,
  yesno: ToggleLeft,
};

/** Lucide icon of a type (J18 rows, T3 rows), matching shared FIELD_TYPE_ICON. */
export function fieldIcon(type: FieldType): LucideIcon {
  return ICONS[type] ?? Type;
}

/** J18 trailing label: "Number", "Select · 3 options". */
export function fieldTypeLabel(def: Pick<FieldDef<unknown>, 'type' | 'options'>): string {
  const label = FS.types[def.type];
  return def.type === 'select'
    ? `${label} · ${fmt(FS.list.options, { n: fieldOptions(def).length })}`
    : label;
}

// ---------- numbers ----------

/** The phone's decimal separator ("." or ","). */
export function decimalSeparator(locale?: string): string {
  try {
    const part = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal');
    return part?.value ?? '.';
  } catch {
    return '.';
  }
}

/** "1,250.5" in the phone's number format (up to 4 decimals). */
export function formatFieldNumber(n: number, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(n);
  } catch {
    return String(n);
  }
}

/**
 * What the person typed, in the phone's format, as a plain number string with "." as the
 * decimal point (shared `parseFieldInput` reads that): "1.250,5" → "1250.5" where "," is decimal.
 */
export function toPlainNumber(input: string, separator = decimalSeparator()): string {
  const t = input.trim().replace(/\s/g, '');
  if (separator === ',') return t.replace(/\./g, '').replace(',', '.');
  return t.replace(/,/g, '');
}

/** The number as it goes back into the inline editor ("1250,5" where "," is decimal). */
export function numberForEditing(n: number, separator = decimalSeparator()): string {
  const s = String(n);
  return separator === ',' ? s.replace('.', ',') : s;
}

// ---------- dates ----------

/** Local noon of a `YYYY-MM-DD` day (safe across time zones). */
export function ymdToMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime();
}

/** `YYYY-MM-DD` of a picked day (T5 field variant). */
export function msToYmd(ms: number): string {
  return localDayKey(ms);
}

let longDate: Intl.DateTimeFormat | null = null;
let shortDate: Intl.DateTimeFormat | null = null;

/** "Fri 5 Dec" (T3; 16.1 date rules, never red). */
export function formatFieldDate(ymd: string): string {
  const ms = ymdToMs(ymd);
  if (ms == null) return ymd;
  longDate ??= new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return longDate.format(ms).replace(',', '');
}

/** "5 Dec" (Table cells). */
export function formatFieldDateShort(ymd: string): string {
  const ms = ymdToMs(ymd);
  if (ms == null) return ymd;
  shortDate ??= new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  return shortDate.format(ms);
}

// ---------- values ----------

/**
 * A value as the reader sees it, or null when empty. Yes or no is never empty ("Yes" / "No").
 * `short` gives the Table forms (date "5 Dec", text first line).
 */
export function fieldDisplay(
  def: Pick<FieldDef<unknown>, 'type' | 'options'>,
  value: unknown,
  opts: { short?: boolean } = {},
): string | null {
  if (def.type === 'yesno') return value === true ? FS.task.yes : FS.task.no;
  if (value === undefined || value === null || value === '') return null;
  switch (def.type) {
    case 'text':
      return typeof value === 'string' ? value : null;
    case 'number':
      return typeof value === 'number' ? formatFieldNumber(value) : null;
    case 'date':
      return typeof value === 'string'
        ? opts.short
          ? formatFieldDateShort(value)
          : formatFieldDate(value)
        : null;
    case 'select':
      return fieldOptions(def).find((o) => o.id === value)?.name ?? null;
    default:
      return null;
  }
}

/** T3 row label for screen readers: "Cost, 1,250.5" / "Room, empty" / "Paid, on". */
export function fieldRowLabel(
  name: string,
  def: Pick<FieldDef<unknown>, 'type' | 'options'>,
  value: unknown,
): string {
  if (def.type === 'yesno')
    return fmt(FS.task.rowLabel, { field: name, value: value === true ? FS.task.on : FS.task.off });
  return fmt(FS.task.rowLabel, {
    field: name,
    value: fieldDisplay(def, value) ?? FS.task.empty,
  });
}

export type FieldInputResult =
  { ok: true; value: FieldValue | null } | { ok: false; error: string };

/**
 * Read an inline edit (Text, Number) into a stored value; empty clears. Numbers are read in the
 * phone's format. An unreadable number gives "Enter a number." (the old value is restored).
 */
export function readFieldInput(
  def: Pick<FieldDef<unknown>, 'type' | 'options'>,
  raw: string,
  separator = decimalSeparator(),
): FieldInputResult {
  const input = def.type === 'number' ? toPlainNumber(raw, separator) : raw;
  if (def.type === 'number' && input !== '' && !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(input))
    return { ok: false, error: FS.task.enterNumber };
  const res = parseFieldInput(def, input);
  if ('error' in res) return { ok: false, error: def.type === 'number' ? FS.task.enterNumber : '' };
  return { ok: true, value: res.value };
}

// ---------- J19 draft ----------

export type FieldDraft = {
  name: string;
  type: FieldType | null;
  options: FieldOption[];
};

/** The J19 starting point: empty for a new field, else the field as it is. */
export function initialDraft(def?: FieldDef<unknown> | null): FieldDraft {
  if (!def) return { name: '', type: null, options: [] };
  return { name: def.name, type: def.type, options: fieldOptions(def).map((o) => ({ ...o })) };
}

/** Has the person changed anything (Cancel asks "Discard changes?")? */
export function draftDirty(draft: FieldDraft, def?: FieldDef<unknown> | null): boolean {
  const base = initialDraft(def);
  if (draft.name.trim() !== base.name.trim() || draft.type !== base.type) return true;
  if (draft.options.length !== base.options.length) return true;
  return draft.options.some(
    (o, i) => o.id !== base.options[i]?.id || o.name.trim() !== base.options[i]?.name.trim(),
  );
}

export type DraftErrors = { name: string | null; options: string | null };

/** Inline J19 errors (12B.4 validation list). */
export function draftErrors(
  draft: FieldDraft,
  defs: FieldDefs,
  exceptFieldId?: string,
): DraftErrors {
  const code = validateFieldName(draft.name, defs, exceptFieldId);
  const name =
    code === 'required'
      ? FS.errors.required
      : code === 'duplicate'
        ? fmt(FS.errors.duplicate, { name: draft.name.trim() })
        : code === 'reserved'
          ? fmt(FS.errors.reserved, { name: draft.name.trim() })
          : null;
  let options: string | null = null;
  if (draft.type === 'select') {
    const oc = validateFieldOptions(draft.options);
    if (oc === 'required') options = FS.errors.optionsRequired;
    else if (oc === 'empty_option') options = FS.errors.optionEmpty;
    else if (oc === 'duplicate') {
      const seen = new Set<string>();
      const dup = draft.options.find((o) => {
        const k = o.name.trim().toLowerCase();
        if (seen.has(k)) return true;
        seen.add(k);
        return false;
      });
      options = fmt(FS.errors.optionDuplicate, { option: dup?.name.trim() ?? '' });
    }
  }
  return { name, options };
}

/** Can "Add" / "Save" be tapped? */
export function draftValid(draft: FieldDraft, defs: FieldDefs, exceptFieldId?: string): boolean {
  if (!draft.type) return false;
  const e = draftErrors(draft, defs, exceptFieldId);
  return e.name === null && e.options === null;
}

/**
 * D14 Edit field autosave: what of the draft can be saved now, or null. The name saves when valid
 * and changed; options save when the list (blank rows just added left out) is valid and changed.
 */
export function editChanges(
  draft: FieldDraft,
  def: FieldDef<unknown>,
  defs: FieldDefs,
  fieldId: string,
): { name?: string; options?: FieldOption[] } | null {
  const out: { name?: string; options?: FieldOption[] } = {};
  if (draft.name.trim() !== def.name && validateFieldName(draft.name, defs, fieldId) === null)
    out.name = draft.name;
  if (def.type === 'select') {
    const savedIds = new Set(fieldOptions(def).map((o) => o.id));
    const options = draft.options.filter((o) => o.name.trim() !== '' || savedIds.has(o.id));
    const key = (list: readonly FieldOption[]) =>
      JSON.stringify(list.map((o) => [o.id, o.name.trim()]));
    if (validateFieldOptions(options) === null && key(options) !== key(fieldOptions(def)))
      out.options = options;
  }
  return Object.keys(out).length ? out : null;
}

/** Options the edit removes (J19 option-delete alert, rules pause). */
export function removedOptions(
  def: FieldDef<unknown> | null | undefined,
  draft: FieldDraft,
): FieldOption[] {
  const kept = new Set(draft.options.map((o) => o.id));
  return fieldOptions(def ?? null).filter((o) => !kept.has(o.id));
}

/** The `{ todayKey, weekEndKey }` that shared `matchesFieldFilter` needs (week = next 6 days). */
export function todayKeys(nowMs: number): { todayKey: string; weekEndKey: string } {
  const d = new Date(nowMs);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6, 12).getTime();
  return { todayKey: localDayKey(nowMs), weekEndKey: localDayKey(end) };
}
