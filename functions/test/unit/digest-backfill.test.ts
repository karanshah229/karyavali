import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { classifyForBackfill, firstMorningAt } from '../../src/notify/digest-backfill';

const ms = (iso: string) => Date.parse(iso);
const active = { state: 'active' };

describe('KD-42 digest backfill', () => {
  it('first summary is on the next local morning, at the stored time and zone', () => {
    // 01:00 IST on 24 Dec (before 8:00): still the next day, not this morning.
    expect(new Date(firstMorningAt(null, ms('2026-12-23T19:30:00Z'))).toISOString()).toBe(
      '2026-12-25T02:30:00.000Z',
    );
    // 18:00 IST on 24 Dec: 8:00 IST on 25 Dec.
    expect(new Date(firstMorningAt(null, ms('2026-12-24T12:30:00Z'))).toISOString()).toBe(
      '2026-12-25T02:30:00.000Z',
    );
    expect(
      new Date(
        firstMorningAt(
          { timeZone: 'America/New_York', digest: { time: '06:45' } },
          ms('2026-12-24T12:30:00Z'),
        ),
      ).toISOString(),
    ).toBe('2026-12-25T11:45:00.000Z');
    // A bad zone falls back to the default zone.
    expect(firstMorningAt({ timeZone: 'Bad/Zone' }, 0)).toBe(firstMorningAt(null, 0));
  });

  it('classifies people', () => {
    const now = ms('2026-12-24T12:30:00Z');
    expect(classifyForBackfill({ state: 'dormant' }, null, now)).toEqual({
      status: 'dormant',
      nextAt: null,
    });
    expect(classifyForBackfill(active, { digest: { enabled: false } }, now).status).toBe('off');
    expect(classifyForBackfill(active, { digest: { enabled: true } }, now).status).toBe('on');
    expect(
      classifyForBackfill(
        { ...active, digestNextAt: Timestamp.fromMillis(now) },
        { timeZone: 'Asia/Kolkata' },
        now,
      ).status,
    ).toBe('scheduled');
    expect(classifyForBackfill(active, null, now)).toEqual({
      status: 'todo',
      nextAt: ms('2026-12-25T02:30:00Z'),
    });
    // Time set but the switch never touched: still unset, at that time.
    expect(classifyForBackfill(active, { digest: { time: '09:00' } }, now)).toEqual({
      status: 'todo',
      nextAt: ms('2026-12-25T03:30:00Z'),
    });
  });
});
