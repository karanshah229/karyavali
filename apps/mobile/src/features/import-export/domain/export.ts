import { EXPORT_NAME_COLUMNS, parseCsv, toCsv } from '@karyavali/shared';

/** P12 pure helpers (ux-spec 12B.13): error kinds, sizes, names as they appear on this phone. */

export type ExportErrorKind = 'daily_limit' | 'expired' | 'no_access' | 'failed';

/** Maps a callable error to what P12 shows (`failed-precondition` carries `details.code`). */
export function exportErrorKind(error: unknown): ExportErrorKind {
  const e = error as { code?: unknown; details?: { code?: unknown } | null } | null;
  const code = e?.details?.code;
  if (code === 'daily_limit') return 'daily_limit';
  if (code === 'expired') return 'expired';
  if (code === 'no_access') return 'no_access';
  return 'failed';
}

/** "84 KB" / "1.2 MB" for the file card, plus the spoken form. */
export function formatSize(bytes: number): { text: string; kb: number; mb: number | null } {
  const kb = Math.max(1, Math.round(bytes / 1024));
  if (bytes < 1024 * 1024) return { text: `${kb} KB`, kb, mb: null };
  const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return { text: `${mb} MB`, kb, mb };
}

/** The phone's date as `yyyy-mm-dd` (export file names). */
export function localDateKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const BOM = '﻿';

/**
 * Rewrites the name columns of an exported CSV (Assignees, Creator) with names as they appear on
 * this phone. `names` maps a profile name (as the server wrote it) to the local name; only names
 * that belong to exactly one person are in the map. Returns the text unchanged when nothing maps.
 */
export function rewriteCsvNames(text: string, names: ReadonlyMap<string, string>): string {
  if (names.size === 0) return text;
  const body = text.startsWith(BOM) ? text.slice(1) : text;
  const parsed = parseCsv(body, ',');
  const [header, ...rows] = parsed.rows;
  if (!header) return text;
  const cols = header
    .map((h, i) => ((EXPORT_NAME_COLUMNS as readonly string[]).includes(h.trim()) ? i : -1))
    .filter((i) => i >= 0);
  if (cols.length === 0) return text;
  let changed = false;
  const out = rows.map((r) =>
    r.map((cell, i) => {
      if (!cols.includes(i) || !cell) return { value: cell, guard: false as const };
      const next = cell
        .split(', ')
        .map((n) => names.get(n.replace(/^'/, '')) ?? n)
        .join(', ');
      if (next !== cell) changed = true;
      // Re-guard rewritten names (a name could start with "=" or "-").
      return next === cell ? { value: cell, guard: false as const } : next;
    }),
  );
  if (!changed) return text;
  return toCsv([header.map((h) => ({ value: h, guard: false as const })), ...out]);
}

/** Rewrites `people[id].name` of a Karyavali JSON export with names as they appear on this phone. */
export function rewriteJsonNames(
  text: string,
  nameOf: (personId: string) => string | null,
): string {
  let data: { people?: Record<string, { name: string | null }> };
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    return text;
  }
  if (!data.people) return text;
  let changed = false;
  for (const [id, p] of Object.entries(data.people)) {
    const local = nameOf(id);
    if (local && local !== p.name) {
      p.name = local;
      changed = true;
    }
  }
  return changed ? JSON.stringify(data) : text;
}

/** Profile name → local name, for names that belong to exactly one person. */
export function profileToLocalNames(
  people: readonly { profileName: string | null; localName: string }[],
): Map<string, string> {
  const count = new Map<string, number>();
  for (const p of people)
    if (p.profileName) count.set(p.profileName, (count.get(p.profileName) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const p of people)
    if (p.profileName && count.get(p.profileName) === 1 && p.localName !== p.profileName)
      out.set(p.profileName, p.localName);
  return out;
}
