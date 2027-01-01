import { INBOX_PAGE_SIZE, INBOX_TYPES, type InboxType } from '@karyavali/shared';

import { activeDocs, forYouCount, inboxLists, isForYou, UNREAD_LIMIT } from './for-you';

import { plainText, rowText, type InboxDoc, type InboxFilter } from './inbox-view';

const at = (ms: number) => ({ toMillis: () => ms });
const NOW = new Date(2026, 11, 5, 15, 0).getTime();
const MINUTE = 60_000;
const DAY = 86_400_000;

/** A doc about a task of its own, unread, `ago` ms old. */
function doc(id: string, type: InboxType, ago: number, over: Partial<InboxDoc> = {}): InboxDoc {
  return {
    id,
    type,
    types: [type],
    count: 1,
    mergeable: false,
    projectId: 'p1',
    taskId: `t-${id}`,
    commentId: null,
    actorIds: ['k'],
    excerpt: null,
    groupKey: id,
    meta: { taskTitle: 'Buy router', ...over.meta },
    last: { type, actorId: 'k', meta: {} },
    createdAt: at(NOW - ago),
    firstAt: at(NOW - ago),
    readAt: null,
    pending: false,
    ...over,
  };
}
const READ = { readAt: at(NOW) };

/** What shows: [docs of each "For you" row, docs of each row in the days]. */
function split(
  loaded: InboxDoc[],
  over: {
    filter?: InboxFilter;
    unread?: InboxDoc[];
    seen?: InboxDoc[];
    waiting?: string[];
    nowMs?: number;
  } = {},
) {
  const lists = inboxLists({
    filter: over.filter ?? 'all',
    loaded,
    unread: over.unread ?? loaded.filter((d) => d.readAt == null),
    seen: over.seen,
    waiting: new Set(over.waiting),
    nowMs: over.nowMs ?? NOW,
  });
  const ids = (rows: readonly { parts: readonly InboxDoc[] }[]) =>
    rows.map((row) => row.parts.map((p) => p.id).join('+'));
  return { ...lists, top: ids(lists.forYou), news: ids(lists.days.flatMap((d) => d.data)) };
}

describe('what waits for me and what is news (RFC KD-104 3.4)', () => {
  const FOR_YOU: InboxType[] = [
    'approval_asked',
    'approval_asked_tasks',
    'nudged',
    'nudged_tasks',
    'mentioned',
    'replied',
    'assigned',
    'assigned_tasks',
    'import_assigned',
    'sent_back',
    'approver_changed',
    'rule_paused',
    'import_stopped',
    'number_changed',
    'due_reminder',
  ];

  it('every kind has its place; one this version does not know is news', () => {
    for (const type of [...INBOX_TYPES, 'from_the_future' as InboxType])
      expect([type, isForYou(doc('a', type, 0), NOW)]).toEqual([type, FOR_YOU.includes(type)]);
  });

  it('a due reminder only on the day it arrives', () => {
    const due = doc('a', 'due_reminder', MINUTE);
    expect(split([due]).top).toEqual(['a']);
    const tomorrow = split([due], { nowMs: NOW + DAY });
    expect([tomorrow.top, tomorrow.news]).toEqual([[], ['a']]);
    expect(tomorrow.hasUnread).toBe(true);
  });

  it('puts unread rows that wait for me on top, also from earlier days', () => {
    const { top, news, days } = split([
      doc('comment', 'commented', MINUTE),
      doc('nudge', 'nudged', 2 * MINUTE),
      doc('read', 'assigned', 3 * MINUTE, READ),
      doc('old', 'mentioned', DAY),
    ]);
    expect(top).toEqual(['nudge', 'old']);
    expect(news).toEqual(['comment', 'read']);
    expect(days).toHaveLength(1);
  });

  it('a doc with several kinds waits for me when one of them does', () => {
    const merged = doc('a', 'assigned', 0, {
      types: ['assigned', 'commented'],
      last: { type: 'commented', actorId: 'k', meta: {} },
    });
    expect(split([merged]).top).toEqual(['a']);
  });
});

describe('one row per task, also across the sections (3.3)', () => {
  const about = { taskId: 't1' };

  it('unread news about the same task joins its row; read news stays in its day', () => {
    const { top, news, forYou } = split([
      doc('comment', 'commented', MINUTE, about),
      doc('nudge', 'nudged', 2 * MINUTE, about),
      doc('moved', 'status_moved', 3 * MINUTE, { ...about, ...READ }),
      doc('yesterday', 'commented', DAY, about),
      doc('other', 'commented', DAY),
    ]);
    expect(top).toEqual(['comment+nudge+yesterday']);
    expect(news).toEqual(['moved', 'other']);
    expect(forYou[0]?.readAt).toBeNull();
  });

  it('the row says why it is here, also under newer news', () => {
    const says = (...docs: InboxDoc[]) => {
      const text = rowText(split(docs).forYou[0]!, { nameOf: () => 'Karan', formatTime: () => '' });
      return [...text.lines.map((l) => plainText(l.segments)), text.more];
    };
    const moved = doc('moved', 'status_moved', 1, {
      ...about,
      last: { type: 'status_moved', actorId: 'k', meta: { statusName: 'Doing' } },
    });
    const comment = doc('comment', 'commented', 2, about);
    const back = doc('back', 'sent_back', 3, about);
    expect(says(moved, comment, back)).toEqual([
      'Karan moved this to Doing',
      'Karan sent this back',
      1,
    ]);
    expect(says(moved, back, comment)).toEqual([
      'Karan moved this to Doing',
      'Karan sent this back',
      1,
    ]);
  });

  it('news alone stays in its day', () => {
    expect(split([doc('a', 'commented', 0, about), doc('b', 'completed', 0, about)]).news).toEqual([
      'a+b',
    ]);
  });
});

describe('when a row leaves "For you" (3.2)', () => {
  const nudge = doc('a', 'nudged', MINUTE);
  const read = { ...nudge, ...READ };

  it('keeps its place once read, until the next visit', () => {
    const staying = split([read], { seen: [nudge] });
    expect(staying.top).toEqual(['a']);
    expect(staying.forYou[0]?.readAt).not.toBeNull();
    expect(staying.hasUnread).toBe(false);
    const next = split([read]);
    expect([next.top, next.news]).toEqual([[], ['a']]);
  });

  it('also when it is older than the loaded rows', () => {
    const staying = split([], { seen: [nudge] });
    expect(staying.top).toEqual(['a']);
    expect(staying.forYou[0]?.readAt).not.toBeNull();
  });

  it('is unread again at once', () => {
    expect(split([nudge], { seen: [nudge] }).forYou[0]?.readAt).toBeNull();
  });
});

describe('approvals stay until they are decided (3.2)', () => {
  const ask = (id: string, ago: number, over: Partial<InboxDoc> = {}) =>
    doc(id, 'approval_asked', ago, { taskId: 't1', ...over });

  it('read or not, while the task waits for me', () => {
    const waiting = split([ask('a', DAY, READ)], { waiting: ['t1'] });
    expect([waiting.top, waiting.news, waiting.moreApprovals]).toEqual([['a'], [], 0]);
    const decided = split([ask('a', DAY, READ)]);
    expect([decided.top, decided.news]).toEqual([[], ['a']]);
  });

  it('only the newest request: an earlier one is history', () => {
    const lists = split([ask('b', MINUTE, READ), ask('a', 2 * MINUTE, READ)], { waiting: ['t1'] });
    expect([lists.top, lists.news]).toEqual([['b'], ['a']]);
  });

  it('a nudge to approve and a change of approver count too, other rows about the task do not', () => {
    const nudge = (toApprove: boolean) =>
      doc('a', 'nudged', 0, { ...READ, taskId: 't1', meta: { taskTitle: 'x', toApprove } });
    expect(split([nudge(true)], { waiting: ['t1'] }).top).toEqual(['a']);
    expect(split([nudge(false)], { waiting: ['t1'] })).toMatchObject({ top: [], moreApprovals: 1 });
    const changed = doc('a', 'approver_changed', 0, { ...READ, taskId: 't1' });
    expect(split([changed], { waiting: ['t1'] }).top).toEqual(['a']);
  });

  it('counts waiting tasks without a row', () => {
    const lists = split([ask('a', 0)], { waiting: ['t1', 't2', 't3'] });
    expect([lists.top, lists.moreApprovals, lists.approvalList]).toEqual([['a'], 2, false]);
  });

  it('says when a row about several tasks may mean the same ones', () => {
    const list = doc('a', 'approval_asked_tasks', 0, {
      taskId: null,
      meta: { taskCount: 2 },
    });
    expect(split([list], { waiting: ['t1', 't2'] })).toMatchObject({
      moreApprovals: 2,
      approvalList: true,
    });
    expect(split([{ ...list, ...READ }], { waiting: ['t1', 't2'] })).toMatchObject({
      top: [],
      moreApprovals: 2,
      approvalList: false,
    });
  });

  it('a read one further down than the first page is counted: loading more never moves rows', () => {
    const page = Array.from({ length: INBOX_PAGE_SIZE }, (_, i) =>
      doc(`n${i}`, 'commented', i * MINUTE, READ),
    );
    const lists = split([...page, ask('a', DAY, READ)], { waiting: ['t1'] });
    expect([lists.top, lists.moreApprovals]).toEqual([[], 1]);
    expect(lists.news).toContain('a');
  });

  it('only "All" has them: the other filters show what they say', () => {
    for (const filter of ['unread', 'mentions'] as const)
      expect(split([ask('a', 0, READ)], { filter, waiting: ['t1', 't2'] })).toMatchObject({
        top: [],
        moreApprovals: 0,
      });
  });
});

describe('more unread rows than the first page', () => {
  /** 80 new comments, then two things that wait for me. */
  const comments = Array.from({ length: 80 }, (_, i) => doc(`c${i}`, 'commented', i * MINUTE));
  const old = [doc('nudge', 'nudged', 3 * DAY), doc('ask', 'approval_asked', 4 * DAY)];
  const unread = [...old, ...comments];

  it('what waits for me shows without scrolling', () => {
    const lists = split(comments.slice(0, INBOX_PAGE_SIZE), { unread });
    expect(lists.top).toEqual(['nudge', 'ask']);
    expect(lists.news).toHaveLength(INBOX_PAGE_SIZE);
  });

  it('"Unread" has them all, newest first', () => {
    const lists = split(comments.slice(0, INBOX_PAGE_SIZE), { unread, filter: 'unread' });
    expect(lists.top).toEqual(['nudge', 'ask']);
    expect(lists.news).toEqual(comments.map((c) => c.id));
  });

  it('beyond the limit of the listener, older ones show in their day and do not move up', () => {
    const many = Array.from({ length: UNREAD_LIMIT }, (_, i) => doc(`c${i}`, 'commented', i));
    const lists = split([...many, old[0]!], { unread: many });
    expect(lists.top).toEqual([]);
    expect(lists.news.at(-1)).toBe('nudge');
  });

  it('a new row that only one listener has yet is in "For you" at once', () => {
    expect(activeDocs([], [], [doc('a', 'nudged', 0)])).toHaveLength(1);
    expect(split([doc('a', 'nudged', 0)], { unread: [] }).top).toEqual(['a']);
  });
});

describe('the other filters', () => {
  it('"Unread": what is unread, and what I just read', () => {
    const a = doc('a', 'nudged', 0);
    const lists = split([a, doc('b', 'commented', 1, READ), doc('c', 'commented', 2)], {
      filter: 'unread',
      seen: [doc('b', 'commented', 1)],
    });
    expect([lists.top, lists.news]).toEqual([['a'], ['b', 'c']]);
  });

  it('"Mentions": only those, the unread ones on top', () => {
    const lists = split([doc('m', 'mentioned', 1), doc('r', 'replied', 2, READ)], {
      filter: 'mentions',
      unread: [doc('a', 'nudged', 0), doc('m', 'mentioned', 1)],
    });
    expect([lists.top, lists.news]).toEqual([['m'], ['r']]);
    expect(lists.hasUnread).toBe(true);
  });
});

describe('older daily summaries never count as unread (3.3)', () => {
  const summary = (id: string, days: number, over: Partial<InboxDoc> = {}) =>
    doc(id, 'daily_summary', days * DAY, { taskId: null, projectId: null, ...over });

  it('no dot, not under "Unread", nothing to mark', () => {
    const rows = [summary('new', 0), summary('old', 1)];
    const all = split(rows);
    expect(all.days.map((d) => d.data[0]?.readAt == null)).toEqual([true, false]);
    expect([...all.oldSummaries]).toEqual(['old']);
    expect(split(rows, { filter: 'unread' }).news).toEqual(['new']);
    expect(split([summary('new', 0, READ), summary('old', 1)]).hasUnread).toBe(false);
  });
});

describe('the number on the tab', () => {
  it('counts unread rows of "For you", not news and not docs', () => {
    expect(
      forYouCount(
        [
          doc('a', 'nudged', 0, { taskId: 't1' }),
          doc('b', 'assigned', 1, { taskId: 't1' }),
          doc('c', 'commented', 2, { taskId: 't1' }),
          doc('d', 'mentioned', 3),
          doc('e', 'commented', 4),
          doc('f', 'due_reminder', DAY),
        ],
        NOW,
      ),
    ).toBe(2);
    expect(forYouCount([], NOW)).toBe(0);
  });
});
