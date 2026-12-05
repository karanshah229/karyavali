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
  it('keeps digits only and parses hours + minutes', () => {
    expect(digitsOnly('1a2b3')).toBe('12');
    expect(digitsOnly(' 7 ')).toBe('7');
    expect(fieldsMinutes('1', '30')).toBe(90);
    expect(fieldsMinutes('', '45')).toBe(45);
    expect(fieldsMinutes('2', '')).toBe(120);
    expect(fieldsMinutes('', '')).toBe(0);
    expect(fieldsMinutes('0', '75')).toBe(59); // minutes field caps at 59
  });

  it('chips set the fields (never add)', () => {
    expect(fieldsFor(15)).toEqual({ hours: '', minutes: '15' });
    expect(fieldsFor(60)).toEqual({ hours: '1', minutes: '' });
    expect(fieldsFor(135)).toEqual({ hours: '2', minutes: '15' });
  });

  it('enables "Log time" above 0 and refuses over 24 hours', () => {
    expect(checkDuration(0)).toBe('empty');
    expect(checkDuration(1)).toBe('ok');
    expect(checkDuration(24 * 60)).toBe('ok');
    expect(checkDuration(24 * 60 + 1)).toBe('too_long');
  });

  it('formats and speaks durations (never days)', () => {
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(150)).toBe('2h 30m');
    expect(formatDuration(26 * 60 + 15)).toBe('26h 15m');
    expect(spokenDuration(255)).toBe('4 hours 15 minutes');
    expect(spokenDuration(60)).toBe('1 hour');
    expect(spokenDuration(61)).toBe('1 hour 1 minute');
    expect(spokenDuration(45)).toBe('45 minutes');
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
