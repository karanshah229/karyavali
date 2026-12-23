/**
 * KD-42 one-time backfill: the daily summary is on by default now, but people
 * who never touched the switch have no `people/{pid}.digestNextAt`, so
 * `sendDigest` never picks them up. This sets it for every active person whose
 * `prefs/main.digest.enabled` is unset, from the next local morning (their
 * stored time zone, else the default zone; their stored time, else 8:00).
 *
 * Idempotent: people who already have a `digestNextAt`, turned the summary
 * off or on themselves, or are dormant are left alone, and each write
 * re-checks inside a transaction. Run it with functions/scripts/digest-backfill.mjs
 * after the functions that read the new default are deployed (the old
 * `sendDigest` would remove what this writes).
 */
import {
  FieldPath,
  Timestamp,
  type DocumentData,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  COL,
  addDays,
  digestNextAt,
  digestUnset,
  resolveDigest,
  resolvePrefs,
  zonedDayStart,
  zonedYmd,
} from '@karyavali/shared';

/** dormant: not signed up; off / on: set by the person; scheduled: has a time already; todo: needs one. */
export type BackfillStatus = 'dormant' | 'off' | 'on' | 'scheduled' | 'todo';

export interface BackfillCounts {
  people: number;
  dormant: number;
  off: number;
  on: number;
  scheduled: number;
  todo: number;
  /** Written this run (0 in a dry run). */
  written: number;
  /** Changed between the read and the write, so left alone. */
  skipped: number;
}

/** The first summary of a backfilled person: their summary time on the next local day. */
export function firstMorningAt(prefs: Record<string, unknown> | null, nowMs: number): number {
  const p = resolvePrefs(prefs);
  const tomorrow = zonedDayStart(addDays(zonedYmd(nowMs, p.timeZone), 1), p.timeZone);
  const at = digestNextAt(
    { ...resolveDigest(p.digest), enabled: true },
    p.timeZone,
    Math.max(nowMs, tomorrow - 1),
  );
  // digestNextAt only returns null when the summary is off, never here.
  return at ?? tomorrow;
}

/** What the backfill does with one person. */
export function classifyForBackfill(
  person: DocumentData,
  prefs: Record<string, unknown> | null,
  nowMs: number,
): { status: BackfillStatus; nextAt: number | null } {
  if (person.state !== 'active') return { status: 'dormant', nextAt: null };
  const digest = (prefs ?? {}).digest;
  if (!digestUnset(digest))
    return { status: resolveDigest(digest).enabled ? 'on' : 'off', nextAt: null };
  if (person.digestNextAt instanceof Timestamp) return { status: 'scheduled', nextAt: null };
  return { status: 'todo', nextAt: firstMorningAt(prefs, nowMs) };
}

const prefsOf = (snap: DocumentSnapshot | undefined): Record<string, unknown> | null =>
  snap?.exists ? (snap.data() ?? null) : null;

/** Go through every person; with `write`, set digestNextAt for the ones marked todo. */
export async function backfillDigest(
  db: Firestore,
  nowMs: number,
  opts: { write: boolean; pageSize?: number; log?: (line: string) => void },
): Promise<BackfillCounts> {
  const counts: BackfillCounts = {
    people: 0,
    dormant: 0,
    off: 0,
    on: 0,
    scheduled: 0,
    todo: 0,
    written: 0,
    skipped: 0,
  };
  const people = db.collection(COL.people);
  let last: DocumentSnapshot | null = null;
  for (;;) {
    let q = people.orderBy(FieldPath.documentId()).limit(opts.pageSize ?? 300);
    if (last) q = q.startAfter(last);
    const page = await q.get();
    if (page.empty) break;
    last = page.docs[page.docs.length - 1] ?? null;
    const prefs = await db.getAll(...page.docs.map((d) => d.ref.collection(COL.prefs).doc('main')));
    for (const [i, person] of page.docs.entries()) {
      counts.people++;
      const { status, nextAt } = classifyForBackfill(person.data(), prefsOf(prefs[i]), nowMs);
      counts[status]++;
      if (status !== 'todo' || nextAt === null) continue;
      opts.log?.(`todo ${person.id} -> ${new Date(nextAt).toISOString()}`);
      if (!opts.write) continue;
      const prefsRef = person.ref.collection(COL.prefs).doc('main');
      const wrote = await db.runTransaction(async (tx) => {
        const [p, pr] = await tx.getAll(person.ref, prefsRef);
        if (!p?.exists) return false;
        const again = classifyForBackfill(p.data() ?? {}, prefsOf(pr), nowMs);
        if (again.status !== 'todo' || again.nextAt === null) return false;
        tx.update(person.ref, { digestNextAt: Timestamp.fromMillis(again.nextAt) });
        return true;
      });
      if (wrote) counts.written++;
      else counts.skipped++;
    }
  }
  return counts;
}
