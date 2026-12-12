import {
  checkDuration,
  digitsOnly,
  fieldsFor,
  fieldsMinutes,
  formatDuration,
  sortEntries,
  spokenDuration,
  timeSummary,
  workDateLabel,
  workDayKeys,
} from './time-spent';

const NOW = new Date(2026, 11, 5, 15).getTime(); // Saturday 5 Dec 2026

describe('T20 duration fields', () => {
  const f = (days: string, hours: string, minutes: string) => ({ days, hours, minutes });

  it('keeps digits only and parses days + hours + minutes (1 day = 24 h)', () => {
    expect(digitsOnly('1a2b3')).toBe('12');
    expect(digitsOnly(' 7 ')).toBe('7');
    expect(fieldsMinutes(f('', '1', '30'))).toBe(90);
    expect(fieldsMinutes(f('', '', '45'))).toBe(45);
    expect(fieldsMinutes(f('1', '2', ''))).toBe(1560);
    expect(fieldsMinutes(f('', '', ''))).toBe(0);
    expect(fieldsMinutes(f('0', '0', '75'))).toBe(59); // minutes field caps at 59
    expect(fieldsMinutes(f('', '30', ''))).toBe(23 * 60); // hours field caps at 23
  });

  it('loads an entry into the fields for editing', () => {
    expect(fieldsFor(15)).toEqual(f('', '', '15'));
    expect(fieldsFor(60)).toEqual(f('', '1', ''));
    expect(fieldsFor(1590)).toEqual(f('1', '2', '30'));
  });

  it('enables "Log time" above 0 and refuses over 7 days', () => {
    expect(checkDuration(0)).toBe('empty');
    expect(checkDuration(1)).toBe('ok');
    expect(checkDuration(7 * 24 * 60)).toBe('ok');
    expect(checkDuration(7 * 24 * 60 + 1)).toBe('too_long');
  });

  it('formats and speaks durations, with days from 24 h', () => {
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(150)).toBe('2h 30m');
    expect(formatDuration(26 * 60 + 30)).toBe('1d 2h 30m');
    expect(spokenDuration(255)).toBe('4 hours 15 minutes');
    expect(spokenDuration(60)).toBe('1 hour');
    expect(spokenDuration(61)).toBe('1 hour 1 minute');
    expect(spokenDuration(45)).toBe('45 minutes');
    expect(spokenDuration(0)).toBe('0 minutes');
    expect(spokenDuration(1440)).toBe('1 day');
    expect(spokenDuration(2 * 1440 + 61)).toBe('2 days 1 hour 1 minute');
  });
});

describe('T20 dates and entries', () => {
  it('labels work dates', () => {
    const { today, yesterday } = workDayKeys(NOW);
    expect(today).toBe('2026-12-05');
    expect(yesterday).toBe('2026-12-04');
    expect(workDateLabel(today, NOW)).toBe('Today');
    expect(workDateLabel(yesterday, NOW)).toBe('Yesterday');
    expect(workDateLabel('2026-12-02', NOW)).toBe('Wed 2 Dec');
    expect(workDateLabel('2025-12-02', NOW)).toBe('Tue 2 Dec 2025');
  });

  it('sorts newest work date first, then newest entry (pending first)', () => {
    const e = (id: string, workDate: string, createdAtMs: number | null) => ({
      id,
      workDate,
      createdAtMs,
    });
    const sorted = sortEntries([
      e('a', '2026-12-03', 1),
      e('b', '2026-12-05', 5),
      e('c', '2026-12-05', null),
      e('d', '2026-12-05', 9),
    ]);
    expect(sorted.map((x) => x.id)).toEqual(['c', 'd', 'b', 'a']);
  });

  it('totals from entries once loaded, else from the task', () => {
    expect(
      timeSummary({
        entries: [
          { personId: 'me', minutes: 120 },
          { personId: 'amit', minutes: 75 },
          { personId: 'me', minutes: 60 },
        ],
        task: { timeLoggedMinutes: 10 },
      }),
    ).toEqual({
      total: 255,
      people: [
        { personId: 'me', minutes: 180 },
        { personId: 'amit', minutes: 75 },
      ],
    });
    expect(
      timeSummary({ entries: null, task: { timeLoggedMinutes: 90, timeByPerson: { me: 90 } } }),
    ).toEqual({ total: 90, people: [{ personId: 'me', minutes: 90 }] });
  });
});
