/**
 * Validation for user input and project/task shapes. Pure, shared by the app
 * (inline errors) and the write contracts (which throw on invalid input).
 *
 * Every validator returns `null` when valid, else a stable error code. The app
 * maps codes to the strings in ux-spec §16.
 */
import type { Column, StatusCategory } from './types';
import { STATUS_CATEGORIES } from './types';

export const LIMITS = {
  projectName: 40,
  projectDescription: 280,
  projectKeyMin: 2,
  projectKeyMax: 5,
  taskTitle: 500,
  taskDescription: 10_000,
  statusName: 24,
  maxColumns: 30,
  tagName: 30,
  maxTags: 100,
  maxTagsPerTask: 50,
  checklistText: 500,
  maxChecklistItems: 200,
  maxAssignees: 50,
  commentBody: 10_000,
  maxMentions: 50,
  sentBackReason: 500,
} as const;

/** The UI creates and shows subtasks up to this depth (top-level task = depth 1). The model allows any depth. */
export const MAX_UI_TASK_DEPTH = 3;

export type ValidationCode =
  | 'required'
  | 'too_long'
  | 'key_format'
  | 'key_length'
  | 'key_taken'
  | 'newline'
  | 'no_open_status'
  | 'no_done_status'
  | 'duplicate_id'
  | 'too_many'
  | 'unknown_column'
  | 'invalid_category'
  | 'last_of_category'
  | 'same_column'
  | 'depth_limit'
  | 'cycle'
  | 'nested_reply'
  | 'self_relation'
  | 'deleted'
  | 'not_allowed'
  | 'invalid';

/** Thrown by the write contracts when input is invalid. */
export class ContractError extends Error {
  constructor(
    readonly code: ValidationCode,
    readonly field: string,
  ) {
    super(`${field}: ${code}`);
    this.name = 'ContractError';
  }
}

/** Throw a ContractError for `field` if `code` is not null. */
export function ensure(code: ValidationCode | null, field: string): void {
  if (code !== null) throw new ContractError(code, field);
}

function textCode(value: unknown, max: number, required: boolean): ValidationCode | null {
  if (typeof value !== 'string') return required ? 'required' : value == null ? null : 'invalid';
  const t = value.trim();
  if (required && t.length === 0) return 'required';
  if (t.length > max) return 'too_long';
  return null;
}

export function validateProjectName(name: unknown): ValidationCode | null {
  return textCode(name, LIMITS.projectName, true);
}

export function validateProjectDescription(description: unknown): ValidationCode | null {
  return textCode(description, LIMITS.projectDescription, false);
}

/** 2–5 characters, A–Z and 0–9, starting with a letter (A18). */
export function validateProjectKey(
  key: unknown,
  keysInUse: readonly string[] = [],
): ValidationCode | null {
  if (typeof key !== 'string' || key.length === 0) return 'required';
  if (key.length < LIMITS.projectKeyMin || key.length > LIMITS.projectKeyMax) return 'key_length';
  if (!/^[A-Z][A-Z0-9]*$/.test(key)) return 'key_format';
  if (keysInUse.includes(key)) return 'key_taken';
  return null;
}

/**
 * Key suggested from a project name (J2): first letters of the words when the
 * name has 2+ words, else the start of the name; A–Z/0–9 only, 2–5 chars.
 * Returns '' when nothing usable can be derived.
 */
export function deriveProjectKey(name: string): string {
  const ascii = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const words = ascii.split(/[^A-Z0-9]+/).filter(Boolean);
  const firstLetter = words.findIndex((w) => /^[A-Z]/.test(w));
  if (firstLetter < 0) return '';
  const usable = words.slice(firstLetter);
  let key = usable.length >= 2 ? usable.map((w) => w[0]).join('') : (usable[0] ?? '');
  if (key.length < LIMITS.projectKeyMin) key = usable.join('');
  key = key.slice(0, LIMITS.projectKeyMax);
  return key.length >= LIMITS.projectKeyMin ? key : '';
}

/**
 * Internal project key (D9: keys are not shown or edited). Derived from the name, or "PR" when
 * nothing usable can be derived; when the key is already used by one of the person's projects
 * (the same rule as `validateProjectKey`'s key_taken), a number replaces the end: HS → HS2, HS3…
 * Always passes `validateProjectKey(key, keysInUse)`.
 */
export function uniqueProjectKey(name: string, keysInUse: readonly string[] = []): string {
  const base = deriveProjectKey(name) || 'PR';
  if (validateProjectKey(base, keysInUse) === null) return base;
  for (let n = 2; n < 10_000; n++) {
    const suffix = String(n);
    const key = base.slice(0, LIMITS.projectKeyMax - suffix.length) + suffix;
    if (validateProjectKey(key, keysInUse) === null) return key;
  }
  return base;
}

/** Task titles: 1–500 characters after trimming, no newlines. */
export function validateTaskTitle(title: unknown): ValidationCode | null {
  if (typeof title === 'string' && /[\r\n]/.test(title)) return 'newline';
  return textCode(title, LIMITS.taskTitle, true);
}

export function validateTaskDescription(description: unknown): ValidationCode | null {
  return textCode(description, LIMITS.taskDescription, false);
}

export function validateStatusName(name: unknown): ValidationCode | null {
  return textCode(name, LIMITS.statusName, true);
}

export function validateTagName(name: unknown): ValidationCode | null {
  return textCode(name, LIMITS.tagName, true);
}

export function validateChecklistText(text: unknown): ValidationCode | null {
  return textCode(text, LIMITS.checklistText, true);
}

/** Comment bodies: 1–10 000 characters after trimming (newlines allowed). */
export function validateCommentBody(body: unknown): ValidationCode | null {
  return textCode(body, LIMITS.commentBody, true);
}

/**
 * A project's Statuses: 1–30 columns, unique ids, valid names and categories,
 * at least one Not started (`open`) and one Done status (A17).
 */
export function validateColumns(columns: readonly Column[]): ValidationCode | null {
  if (columns.length > LIMITS.maxColumns) return 'too_many';
  const ids = new Set<string>();
  for (const c of columns) {
    if (typeof c.id !== 'string' || c.id.length === 0) return 'invalid';
    if (ids.has(c.id)) return 'duplicate_id';
    ids.add(c.id);
    const nameCode = validateStatusName(c.name);
    if (nameCode) return nameCode;
    if (!(STATUS_CATEGORIES as readonly string[]).includes(c.category)) return 'invalid_category';
  }
  if (!columns.some((c) => c.category === 'open')) return 'no_open_status';
  if (!columns.some((c) => c.category === 'done')) return 'no_done_status';
  return null;
}

/** Can this Status be deleted? Not the last of its type for Not started / Done (J6). */
export function canDeleteColumn(
  columns: readonly Column[],
  columnId: string,
): ValidationCode | null {
  const col = columns.find((c) => c.id === columnId);
  if (!col) return 'unknown_column';
  return validateColumns(columns.filter((c) => c.id !== columnId)) === null
    ? null
    : 'last_of_category';
}

/** Can this Status change type to `category`? */
export function canChangeColumnCategory(
  columns: readonly Column[],
  columnId: string,
  category: StatusCategory,
): ValidationCode | null {
  if (!columns.some((c) => c.id === columnId)) return 'unknown_column';
  if (!(STATUS_CATEGORIES as readonly string[]).includes(category)) return 'invalid_category';
  const next = columns.map((c) => (c.id === columnId ? { ...c, category } : c));
  return validateColumns(next) === null ? null : 'last_of_category';
}

/** Depth of a task from its ancestorIds (top-level = 1). */
export function taskDepth(ancestorIds: readonly string[] | null | undefined): number {
  return (ancestorIds?.length ?? 0) + 1;
}

/** May the UI add a subtask under a task with these ancestors? (max depth 3) */
export function canAddSubtask(parentAncestorIds: readonly string[] | null | undefined): boolean {
  return taskDepth(parentAncestorIds) < MAX_UI_TASK_DEPTH;
}

/** Statuses sorted in board order. */
export function sortColumns(columns: readonly Column[]): Column[] {
  return [...columns].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
}

/** The column with this id, or undefined. */
export function findColumn(columns: readonly Column[], columnId: string): Column | undefined {
  return columns.find((c) => c.id === columnId);
}

/** First Status of a type in board order (e.g. the default for quick add, or "Complete"). */
export function firstColumnOf(
  columns: readonly Column[],
  category: StatusCategory,
): Column | undefined {
  return sortColumns(columns).find((c) => c.category === category);
}
