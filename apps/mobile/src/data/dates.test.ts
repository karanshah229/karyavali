import { dateWrite, localDayKey, localNoonOfDay, taskDueMs, taskStartMs } from './dates';

const ts = (ms: number) => ({ toMillis: () => ms });
const localNoon = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();

describe('floating date-only due dates (E60)', () => {
  it('keys and local noons round-trip', () => {
    expect(localDayKey(new Date(2026, 11, 5, 23, 59).getTime())).toBe('2026-12-05');
    expect(localDayKey(new Date(2026, 0, 1, 0, 0).getTime())).toBe('2026-01-01');
    expect(localNoonOfDay('2026-12-05')).toBe(localNoon(2026, 12, 5));
    expect(localNoonOfDay('2026-02-30')).toBeNull();
    expect(localNoonOfDay(null)).toBeNull();
  });

  it('reads the floating day of new writes (dueDate + 12:00 UTC)', () => {
    const task = { dueAt: ts(Date.UTC(2026, 11, 5, 12)), dueHasTime: false, dueDate: '2026-12-05' };
    expect(taskDueMs(task)).toBe(localNoon(2026, 12, 5));
  });

  it('reads old writes (local noon, no dueDate) as the same calendar day', () => {
    const task = { dueAt: ts(localNoon(2026, 12, 5)), dueHasTime: false };
    expect(localDayKey(taskDueMs(task) as number)).toBe('2026-12-05');
  });

  it('prefers dueDate over the instant, keeps timed values as instants', () => {
    expect(
      taskDueMs({ dueAt: ts(Date.UTC(2026, 11, 4, 12)), dueHasTime: false, dueDate: '2026-12-09' }),
    ).toBe(localNoon(2026, 12, 9));
    const at = Date.UTC(2026, 11, 5, 3, 30);
    expect(taskDueMs({ dueAt: ts(at), dueHasTime: true, dueDate: null })).toBe(at);
    expect(taskDueMs({ dueAt: null })).toBeNull();
  });

  it('reads start dates the same way', () => {
    expect(
      taskStartMs({
        startAt: ts(Date.UTC(2026, 11, 1, 12)),
        startHasTime: false,
        startDate: '2026-12-01',
      }),
    ).toBe(localNoon(2026, 12, 1));
  });

  it('writes date-only values as the day at 12:00 UTC plus its key; timed as the instant', () => {
    expect(dateWrite(new Date(2026, 11, 5, 0, 5).getTime(), false)).toEqual({
      at: Date.UTC(2026, 11, 5, 12),
      day: '2026-12-05',
    });
    const at = new Date(2026, 11, 5, 9).getTime();
    expect(dateWrite(at, true)).toEqual({ at, day: null });
    expect(dateWrite(null, false)).toEqual({ at: null, day: null });
  });
});
