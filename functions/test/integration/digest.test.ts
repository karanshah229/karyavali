/**
 * KD-42 on the emulators: the daily summary is on by default. A new sign-up is
 * scheduled without writing prefs, an explicit off stays off, and the one-time
 * backfill (src/notify/digest-backfill.ts and scripts/digest-backfill.mjs)
 * schedules only active people who never touched the switch, once.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { digestNextAt } from '@karyavali/shared';
import { runDigest } from '../../src/notify/digest';
import { backfillDigest, firstMorningAt } from '../../src/notify/digest-backfill';
import type { PushSender } from '../../src/notify/service';
import {
  cleanup,
  clearFirestore,
  db,
  nextPhone,
  PROJECT_ID,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

type Doc = Record<string, unknown>;
const get = async (p: string): Promise<Doc | null> => (await db.doc(p).get()).data() ?? null;
const nextAtOf = async (pid: string): Promise<number | null> => {
  const v = (await get(`people/${pid}`))?.digestNextAt;
  return v instanceof Timestamp ? v.toMillis() : null;
};
const waitNextAt = (pid: string, pred: (ms: number | null) => boolean, what: string) =>
  waitFor(async () => {
    const ms = await nextAtOf(pid);
    return pred(ms) ? { ms } : null;
  }, what);

let unset: TestUser; // never touched the switch
let off: TestUser; // turned it off
let on: TestUser; // turned it on at 07:30

beforeAll(async () => {
  await clearFirestore();
  [unset, off, on] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
});

afterAll(async () => {
  await cleanup();
});

describe('daily summary on by default (KD-42)', () => {
  it('schedules a new sign-up without any prefs', async () => {
    const { ms } = await waitNextAt(unset.pid, (v) => v !== null, 'sign-up digestNextAt');
    expect((await db.doc(`people/${unset.pid}/prefs/main`).get()).exists).toBe(false);
    // Default zone (Asia/Kolkata) and 8:00, the next one after sign-up.
    expect(ms).toBe(digestNextAt({ enabled: true, time: '08:00' }, 'Asia/Kolkata', ms! - 1));
    expect(ms! - Date.now()).toBeLessThanOrEqual(25 * 3_600_000);
  });

  it('keeps an explicit off off, and an explicit time', async () => {
    await waitNextAt(off.pid, (v) => v !== null, 'sign-up digestNextAt (off)');
    await db.doc(`people/${off.pid}/prefs/main`).set({
      timeZone: 'Europe/Paris',
      digest: { enabled: false },
      updatedAt: FieldValue.serverTimestamp(),
    });
    await waitNextAt(off.pid, (v) => v === null, 'digestNextAt removed');
    await db.doc(`people/${on.pid}/prefs/main`).set({
      timeZone: 'Asia/Kolkata',
      digest: { enabled: true, time: '07:30' },
      updatedAt: FieldValue.serverTimestamp(),
    });
    const { ms } = await waitNextAt(
      on.pid,
      (v) => v !== null && new Date(v).getUTCHours() === 2 && new Date(v).getUTCMinutes() === 0,
      '07:30 IST',
    );
    expect(ms).not.toBeNull();
    // A run far ahead never writes a summary for the person who turned it off.
    const sender: PushSender = (m) =>
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      Promise.resolve(m.tokens.map((token) => ({ token, ok: true })));
    await runDigest(db, Date.now() + 3 * 86_400_000, sender);
    const rows = await db.collection(`people/${off.pid}/inbox`).get();
    expect(rows.docs.filter((d) => d.get('type') === 'daily_summary')).toHaveLength(0);
    expect(await nextAtOf(off.pid)).toBeNull();
  });

  it('backfills people who never touched the switch, once, from the next morning', async () => {
    // People from before KD-42: active with no digestNextAt (prefs with a zone, or no prefs at all).
    const zoned = await signUp(nextPhone());
    await db.doc(`people/${zoned.pid}/prefs/main`).set({
      timeZone: 'America/New_York',
      push: { comments: false },
      updatedAt: FieldValue.serverTimestamp(),
    });
    await waitNextAt(zoned.pid, (v) => v !== null && new Date(v).getUTCHours() === 13, 'NY 8:00');
    await db.doc(`people/${zoned.pid}`).update({ digestNextAt: FieldValue.delete() });
    await waitNextAt(unset.pid, (v) => v !== null, 'unset scheduled');
    await db.doc(`people/${unset.pid}`).update({ digestNextAt: FieldValue.delete() });
    // A dormant person (added by number, never signed up) is never scheduled.
    await db.doc('people/kd42dormant').set({
      state: 'dormant',
      displayName: 'Dormant',
      phoneKey: 'kd42-dormant',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    expect(await nextAtOf(zoned.pid)).toBeNull();

    const now = Date.now();
    const dry = await backfillDigest(db, now, { write: false });
    expect(dry).toMatchObject({ people: 5, dormant: 1, off: 1, on: 1, todo: 2, written: 0 });
    expect(await nextAtOf(unset.pid)).toBeNull();

    // The script's dry run reports the same counts.
    const here = path.dirname(fileURLToPath(import.meta.url));
    const out = execFileSync(
      process.execPath,
      ['scripts/digest-backfill.mjs', '--project', PROJECT_ID],
      { cwd: path.resolve(here, '../..'), encoding: 'utf8' },
    );
    expect(out).toContain('dry run');
    expect(out).toContain('to schedule 2 · written 0');

    const real = await backfillDigest(db, now, { write: true });
    expect(real).toMatchObject({ todo: 2, written: 2, skipped: 0 });
    const ny = await nextAtOf(zoned.pid);
    expect(ny).toBe(firstMorningAt({ timeZone: 'America/New_York' }, now));
    expect(new Date(ny!).getUTCHours()).toBe(13); // 8:00 in New York (EST)
    expect(ny! - now).toBeGreaterThan(0);
    expect(await nextAtOf(unset.pid)).toBe(firstMorningAt(null, now));
    expect(await nextAtOf('kd42dormant')).toBeNull();
    expect(await nextAtOf(off.pid)).toBeNull();

    // Idempotent: a second run finds them scheduled and writes nothing.
    const again = await backfillDigest(db, now + 60_000, { write: true });
    expect(again).toMatchObject({ scheduled: 2, todo: 0, written: 0 });
  });
});
