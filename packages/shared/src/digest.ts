/**
 * Daily summary (M3: I7; ux-spec 12A.15, E54, A64, A69).
 *
 * On by default (KD-42, replaces A64's "off"): unset `enabled` means on; only
 * an explicit `enabled: false` turns it off. `prefs/main.digest {enabled,
 * time 'HH:mm'}` (write with `setDigest`, merged). A Function keeps `people/{pid}.digestNextAt` (the
 * next run, UTC) from the prefs and time zone; `sendDigest` runs every 15
 * minutes for people whose time has come, and writes one Inbox row
 * `daily_summary` (doc `digest_{date}`, groupKey `digest-{date}`, never
 * merged) plus a quiet push (iOS passive, Android channel `digest`, low
 * importance). Days with nothing due, nothing overdue and no unread updates
 * from yesterday are skipped. The switch turns the row off too.
 *
 * What it counts (in the person's zone): open tasks due today or overdue that
 * are theirs (assigned, or unassigned and created by them; task-only tasks
 * included; Linked tasks never), tasks that wait for their approval, whatever the due date (KD-91),
 * and yesterday's Inbox rows still unread.
 */
import { serverTimeOr, type ServerTimeMarker } from './contracts';
import {
  addDays,
  compareYmd,
  dueDateOf,
  parseHm,
  parseYmd,
  ymdKey,
  zonedDayStart,
  zonedInstant,
  zonedYmd,
  type Ymd,
} from './dates';
import { DEFAULT_LOCALE, fillTemplate, pluralText, type Locale, type PluralForms } from './locale';
import { ContractError } from './validation';

export interface DigestPrefs {
  enabled: boolean;
  /** Local time `HH:mm`. */
  time: string;
}

export const DEFAULT_DIGEST: Readonly<DigestPrefs> = { enabled: true, time: '08:00' };

/** Android channel and push kind of the daily summary. */
export const DIGEST_CHANNEL = 'digest';

/** True when the person never set the switch (so the default, on, applies). */
export function digestUnset(stored: unknown): boolean {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Partial<DigestPrefs>;
  return typeof s.enabled !== 'boolean';
}

/** Stored digest prefs with defaults filled in. Only an explicit `false` is off (KD-42). */
export function resolveDigest(stored: unknown): DigestPrefs {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Partial<DigestPrefs>;
  return {
    enabled: s.enabled !== false,
    time: parseHm(s.time) ? (s.time as string) : DEFAULT_DIGEST.time,
  };
}

/** P7 "Daily summary" switch and "Time" row (`setDoc(prefsRef, patch, { merge: true })`). */
export function setDigest<TS = ServerTimeMarker>(
  changes: { enabled?: boolean; time?: string },
  now?: TS,
): { digest: Partial<DigestPrefs>; updatedAt: TS } {
  const digest: Partial<DigestPrefs> = {};
  if (changes.enabled !== undefined) digest.enabled = changes.enabled;
  if (changes.time !== undefined) {
    if (!parseHm(changes.time)) throw new ContractError('invalid', 'digest.time');
    digest.time = changes.time;
  }
  return { digest, updatedAt: serverTimeOr(now) };
}

/** The next run (ms) strictly after `nowMs`, or null when the summary is off. */
export function digestNextAt(digest: DigestPrefs, timeZone: string, nowMs: number): number | null {
  if (!digest.enabled) return null;
  const today = zonedYmd(nowMs, timeZone);
  for (let i = 0; i < 3; i++) {
    const at = zonedInstant(addDays(today, i), digest.time, timeZone);
    if (at > nowMs) return at;
  }
  return zonedInstant(addDays(today, 1), digest.time, timeZone);
}

/** Calendar day the summary is for. */
export function digestDayKey(nowMs: number, timeZone: string): string {
  return ymdKey(zonedYmd(nowMs, timeZone));
}

export const digestItemId = (dateKey: string): string => `digest_${dateKey}`;
export const digestGroupKey = (dateKey: string): string => `digest-${dateKey}`;

/** Instants bounding "yesterday" in the zone: [start, end). */
export function yesterdayRange(nowMs: number, timeZone: string): { fromMs: number; toMs: number } {
  const today = zonedYmd(nowMs, timeZone);
  return {
    fromMs: zonedDayStart(addDays(today, -1), timeZone),
    toMs: zonedDayStart(today, timeZone),
  };
}

/** Latest due instant that can be "due today" in this zone, for the task query (date-only noon UTC included). */
export function digestDueCutoffMs(nowMs: number, timeZone: string): number {
  const today = zonedYmd(nowMs, timeZone);
  const endOfToday = zonedDayStart(addDays(today, 1), timeZone);
  return Math.max(endOfToday, Date.UTC(today.year, today.month - 1, today.day, 12)) + 1;
}

export interface DigestTask {
  title: string;
  dueAtMs: number;
  dueHasTime: boolean;
  dueDate?: string | null;
}

export interface DigestContent {
  dateKey: string;
  dueToday: number;
  overdue: number;
  /** Tasks that wait for this person's approval. */
  approvals: number;
  updates: number;
  overdueTitles: string[];
  todayTitles: string[];
  approvalTitles: string[];
  empty: boolean;
}

function dayOf(t: DigestTask, timeZone: string): Ymd | null {
  if (t.dueHasTime) return zonedYmd(t.dueAtMs, timeZone);
  return parseYmd(dueDateOf({ dueAt: t.dueAtMs, dueHasTime: false, dueDate: t.dueDate ?? null }));
}

/**
 * Count and order what the summary holds. Overdue = due before today; due
 * today = on today's date (date-only by floating day, timed by local day).
 * Overdue oldest first; today timed first by time, then date-only.
 */
export function planDigest(input: {
  tasks: readonly DigestTask[];
  /** Titles of the tasks that wait for their approval, in the order to name them. */
  approvals?: readonly string[];
  unreadYesterday: number;
  nowMs: number;
  timeZone: string;
}): DigestContent {
  const today = zonedYmd(input.nowMs, input.timeZone);
  const overdue: DigestTask[] = [];
  const dueToday: DigestTask[] = [];
  for (const t of input.tasks) {
    const d = dayOf(t, input.timeZone);
    if (!d) continue;
    const c = compareYmd(d, today);
    if (c < 0) overdue.push(t);
    else if (c === 0) dueToday.push(t);
  }
  overdue.sort((a, b) => a.dueAtMs - b.dueAtMs);
  dueToday.sort((a, b) => Number(b.dueHasTime) - Number(a.dueHasTime) || a.dueAtMs - b.dueAtMs);
  const updates = Math.max(0, Math.floor(input.unreadYesterday));
  const approvals = input.approvals ?? [];
  return {
    dateKey: ymdKey(today),
    dueToday: dueToday.length,
    overdue: overdue.length,
    approvals: approvals.length,
    updates,
    overdueTitles: overdue.map((t) => t.title).slice(0, 10),
    todayTitles: dueToday.map((t) => t.title).slice(0, 10),
    approvalTitles: approvals.slice(0, 10),
    empty: dueToday.length + overdue.length + approvals.length + updates === 0,
  };
}

/** Daily summary texts (push, Inbox excerpt) per language (D16). Placeholders: `{n}`, `{list}`, `{last}`, `{names}`, `{counts}`. */
export const DIGEST_TEXT: Record<
  Locale,
  {
    dueToday: PluralForms;
    overdue: PluralForms;
    approvals: PluralForms;
    updates: PluralForms;
    and: string;
    andMore: PluralForms;
    overdueLine: string;
    todayLine: string;
    approveLine: string;
    catchUp: string;
    sentence: string;
  }
> = {
  en: {
    dueToday: { other: '{n} due today' },
    overdue: { other: '{n} overdue' },
    approvals: { other: '{n} to approve' },
    updates: { one: '{n} update yesterday', other: '{n} updates yesterday' },
    and: '{list} and {last}',
    andMore: { other: '{list} and {n} more' },
    overdueLine: 'Overdue: {names}',
    todayLine: 'Today: {names}',
    approveLine: 'To approve: {names}',
    catchUp: 'Open your Inbox to catch up.',
    sentence: 'Your day: {counts}',
  },
  hi: {
    dueToday: { one: 'आज का {n} काम', other: 'आज के {n} काम' },
    overdue: { other: '{n} बकाया' },
    approvals: { other: '{n} मंज़ूरी के लिए' },
    updates: { one: 'कल का {n} अपडेट', other: 'कल के {n} अपडेट' },
    and: '{list} और {last}',
    andMore: { other: '{list} और {n} अन्य' },
    overdueLine: 'बकाया: {names}',
    todayLine: 'आज: {names}',
    approveLine: 'मंज़ूरी के लिए: {names}',
    catchUp: 'सब देखने के लिए इनबॉक्स खोलें।',
    sentence: 'आपका दिन: {counts}',
  },
  fr: {
    dueToday: { other: "{n} pour aujourd'hui" },
    overdue: { other: '{n} en retard' },
    approvals: { other: '{n} à approuver' },
    updates: { one: '{n} mise à jour hier', other: '{n} mises à jour hier' },
    and: '{list} et {last}',
    andMore: { one: '{list} et {n} autre', other: '{list} et {n} autres' },
    overdueLine: 'En retard : {names}',
    todayLine: "Aujourd'hui : {names}",
    approveLine: 'À approuver : {names}',
    catchUp: 'Ouvrez la boîte de réception pour tout voir.',
    sentence: 'Votre journée : {counts}',
  },
  de: {
    dueToday: { other: '{n} heute fällig' },
    overdue: { other: '{n} überfällig' },
    approvals: { other: '{n} freizugeben' },
    updates: { one: '{n} Änderung gestern', other: '{n} Änderungen gestern' },
    and: '{list} und {last}',
    andMore: { other: '{list} und {n} weitere' },
    overdueLine: 'Überfällig: {names}',
    todayLine: 'Heute: {names}',
    approveLine: 'Freizugeben: {names}',
    catchUp: 'Öffne den Eingang, um alles zu sehen.',
    sentence: 'Dein Tag: {counts}',
  },
};

function names(titles: readonly string[], total: number, locale: Locale, shown = 2): string {
  const t = DIGEST_TEXT[locale];
  const head = titles.slice(0, shown);
  const rest = total - head.length;
  if (head.length === 0) return '';
  if (rest <= 0)
    return head.length === 2
      ? fillTemplate(t.and, { list: head[0] ?? '', last: head[1] ?? '' })
      : head.join(', ');
  return pluralText(locale, rest, t.andMore, { list: head.join(', ') });
}

/** "3 due today, 2 overdue, 1 to approve, 5 updates yesterday" (parts at zero left out). */
export function digestCounts(
  c: Pick<DigestContent, 'dueToday' | 'overdue' | 'approvals' | 'updates'>,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const t = DIGEST_TEXT[locale];
  const parts: string[] = [];
  if (c.dueToday) parts.push(pluralText(locale, c.dueToday, t.dueToday));
  if (c.overdue) parts.push(pluralText(locale, c.overdue, t.overdue));
  if (c.approvals) parts.push(pluralText(locale, c.approvals, t.approvals));
  if (c.updates) parts.push(pluralText(locale, c.updates, t.updates));
  return parts.join(', ');
}

/**
 * Inbox excerpt, up to 3 lines: "Overdue: Pay rent" / "Today: Buy router, Call electrician and 1
 * more" / "To approve: Paint the wall".
 */
export function digestExcerpt(c: DigestContent, locale: Locale = DEFAULT_LOCALE): string | null {
  const t = DIGEST_TEXT[locale];
  const lines: string[] = [];
  if (c.overdue)
    lines.push(fillTemplate(t.overdueLine, { names: names(c.overdueTitles, c.overdue, locale) }));
  if (c.dueToday)
    lines.push(fillTemplate(t.todayLine, { names: names(c.todayTitles, c.dueToday, locale) }));
  if (c.approvals)
    lines.push(
      fillTemplate(t.approveLine, { names: names(c.approvalTitles, c.approvals, locale) }),
    );
  return lines.length ? lines.join('\n') : null;
}

/** Push title and body (12A.15), in the recipient's language. */
export function digestPushText(
  c: DigestContent,
  locale: Locale = DEFAULT_LOCALE,
): { title: string; body: string } {
  const total = c.dueToday + c.overdue + c.approvals;
  if (total === 0)
    return {
      title: pluralText(locale, c.updates, DIGEST_TEXT[locale].updates),
      body: DIGEST_TEXT[locale].catchUp,
    };
  const titles = [...c.todayTitles, ...c.overdueTitles, ...c.approvalTitles];
  return { title: digestCounts({ ...c, updates: 0 }, locale), body: names(titles, total, locale) };
}

/** Inbox sentence: "Your day: 3 due today, 2 overdue, 5 updates yesterday". */
export function digestSentence(c: DigestContent, locale: Locale = DEFAULT_LOCALE): string {
  return fillTemplate(DIGEST_TEXT[locale].sentence, { counts: digestCounts(c, locale) });
}
