import { clockLabel, digestMetaLine } from './digest-line';
import { rowText, rowPicture, targetOf, type InboxDoc } from './inbox-view';

describe('daily summary Inbox row (12A.15)', () => {
  it('formats the time in 12 or 24 hours', () => {
    expect(clockLabel('08:00', false)).toBe('8:00 AM');
    expect(clockLabel('13:05', false)).toBe('1:05 PM');
    expect(clockLabel('00:30', false)).toBe('12:30 AM');
    expect(clockLabel('08:00', true)).toBe('08:00');
    expect(clockLabel('8am', true)).toBeNull();
    expect(digestMetaLine('08:00', false)).toBe('Daily summary · 8:00 AM');
    expect(digestMetaLine(null, false)).toBe('Daily summary');
  });

  const row = (meta: InboxDoc['meta']) =>
    ({
      id: 'digest_2026-12-05',
      type: 'daily_summary',
      projectId: null,
      taskId: null,
      commentId: null,
      actorIds: [],
      excerpt: 'Overdue: Pay rent\nToday: Buy router',
      meta,
    }) as unknown as InboxDoc;

  it('lands on My Tasks only when something is due or overdue', () => {
    expect(targetOf(row({ dueToday: 2, overdue: 0, updates: 1 }))).toEqual({ kind: 'my-tasks' });
    expect(targetOf(row({ overdue: 1 }))).toEqual({ kind: 'my-tasks' });
    expect(targetOf(row({ updates: 5 }))).toEqual({ kind: 'none' });
  });

  it('shows a sun tile and the plain excerpt', () => {
    expect(rowPicture(row({}))).toEqual({ actorId: null, icon: 'sun' });
    expect(
      rowText({ ...row({}), parts: [] }, { nameOf: () => '', formatTime: () => '' }).excerpt,
    ).toBe('Overdue: Pay rent\nToday: Buy router');
  });
});
