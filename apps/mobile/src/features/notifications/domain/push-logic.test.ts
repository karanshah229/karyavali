import {
  channelSpecs,
  formatClock,
  HIDE_OFF_ROW_MS,
  permissionFromAndroid,
  permissionFromIos,
  PRIMING_SNOOZE_MS,
  pushTarget,
  reminderHourLabel,
  shouldPrime,
  showNotificationsOffRow,
} from './push-logic';

describe('permission', () => {
  it('maps iOS authorization status', () => {
    expect(permissionFromIos(-1)).toBe('undetermined');
    expect(permissionFromIos(0)).toBe('denied');
    expect(permissionFromIos(1)).toBe('granted');
    expect(permissionFromIos(2)).toBe('granted');
  });

  it('tells never asked from denied on Android 13+ with the local flag', () => {
    expect(permissionFromAndroid({ apiLevel: 33, granted: false, asked: false })).toBe(
      'undetermined',
    );
    expect(permissionFromAndroid({ apiLevel: 34, granted: false, asked: true })).toBe('denied');
    expect(permissionFromAndroid({ apiLevel: 34, granted: true, asked: true })).toBe('granted');
    expect(permissionFromAndroid({ apiLevel: 30, granted: false, asked: false })).toBe('granted');
  });
});

describe('priming and the notifications-off row (F6, 12.3)', () => {
  it('primes once per reason, only before the system asked', () => {
    expect(shouldPrime('undetermined', {}, 'assign', null, 0)).toBe(true);
    expect(shouldPrime('undetermined', { assign: true }, 'assign', null, 0)).toBe(false);
    expect(shouldPrime('undetermined', { assign: true }, 'inbox', null, 0)).toBe(true);
    expect(shouldPrime('denied', {}, 'inbox', null, 0)).toBe(false);
    expect(shouldPrime('granted', {}, 'inbox', null, 0)).toBe(false);
  });

  it('waits a day after first-time setup asked (KD-1)', () => {
    const at = 1_000_000;
    expect(shouldPrime('undetermined', {}, 'inbox', at, at + 1000)).toBe(false);
    expect(shouldPrime('undetermined', {}, 'inbox', at, at + PRIMING_SNOOZE_MS)).toBe(true);
  });

  it('hides the row for 30 days after "×"', () => {
    const now = 10 * HIDE_OFF_ROW_MS;
    expect(showNotificationsOffRow('granted', null, now)).toBe(false);
    expect(showNotificationsOffRow('unknown', null, now)).toBe(false);
    expect(showNotificationsOffRow('denied', null, now)).toBe(true);
    expect(showNotificationsOffRow('undetermined', now - 1000, now)).toBe(false);
    expect(showNotificationsOffRow('undetermined', now - HIDE_OFF_ROW_MS, now)).toBe(true);
  });
});

describe('push tap target (E35)', () => {
  it('reads the data payload', () => {
    expect(
      pushTarget({
        inboxId: 'in1',
        type: 'commented',
        projectId: 'p1',
        taskId: 't1',
        commentId: 'c1',
        badge: '3',
      }),
    ).toEqual({
      inboxId: 'in1',
      target: { kind: 'task', projectId: 'p1', taskId: 't1', commentId: 'c1' },
    });
    expect(
      pushTarget({ inboxId: 'x', type: 'added_to_project', projectId: 'p1', taskId: '' }),
    ).toEqual({ inboxId: 'x', target: { kind: 'project', projectId: 'p1' } });
    expect(pushTarget({ type: 'nope' })).toBeNull();
    expect(pushTarget(undefined)).toBeNull();
  });
});

describe('channels and times', () => {
  it('has one channel per P7 switch', () => {
    const specs = channelSpecs({
      assignments: 'A',
      mentions: 'M',
      comments: 'C',
      status: 'S',
      reminders: 'R',
    });
    expect(specs.map((s) => s.id)).toEqual([
      'assignments',
      'mentions',
      'comments',
      'status',
      'reminders',
    ]);
    expect(specs.find((s) => s.id === 'comments')?.importance).toBe(3);
  });

  it('formats the 9:00 footnote and due times in 12/24 h', () => {
    expect(reminderHourLabel(false)).toBe('9:00 AM');
    expect(reminderHourLabel(true)).toBe('09:00');
    const ms = new Date(2026, 11, 5, 17, 5).getTime();
    expect(formatClock(ms, false)).toBe('5:05 PM');
    expect(formatClock(ms, true)).toBe('17:05');
    expect(formatClock(new Date(2026, 11, 5, 0, 30).getTime(), false)).toBe('12:30 AM');
  });
});
