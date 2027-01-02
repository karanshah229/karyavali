import { INBOX_TYPES, type InboxMeta, type InboxType } from '@karyavali/shared';

import { useLocaleStore } from '@/i18n';

import {
  clipName,
  clipNames,
  dailyCounts,
  dayKey,
  eventSegments,
  daySections,
  inboxSections,
  mergeByTask,
  moreText,
  dayTitle,
  matchesFilter,
  NAME_LIMIT,
  olderSummaryIds,
  plainText,
  relativeTime,
  rowLabel,
  rowPicture,
  rowText,
  segmentsOf,
  spokenTime,
  targetOf,
  unreadIds,
  type InboxDoc,
  type SentenceContext,
} from './inbox-view';
import { welcomeModel } from './welcome';

const NAMES: Record<string, string> = { a: 'Amit', k: 'Karan', p: 'Priya', r: 'Rajesh' };
const ctx: SentenceContext = {
  nameOf: (id) => NAMES[id] ?? 'Someone',
  formatTime: () => '5:30 PM',
};
const at = (ms: number) => ({ toMillis: () => ms });
const NOW = new Date(2026, 11, 5, 15, 0).getTime();

function item(over: Partial<InboxDoc> & { type: InboxType }): InboxDoc {
  return {
    id: 'i1',
    types: [over.type],
    count: 1,
    mergeable: false,
    projectId: 'p1',
    taskId: 't1',
    commentId: null,
    actorIds: ['k'],
    excerpt: null,
    groupKey: 't1_2026-12-05',
    meta: { taskTitle: 'Buy router', projectName: 'Home setup' },
    last: { type: over.type, actorId: 'k', meta: {} },
    createdAt: at(NOW - 2 * 60_000),
    firstAt: at(NOW - 2 * 60_000),
    readAt: null,
    pending: false,
    ...over,
  };
}

/** The one row that these docs make, as plain text: title, what happened, comments, "and 2 more". */
function read(...docs: InboxDoc[]) {
  const rows = mergeByTask(docs);
  expect(rows).toHaveLength(1);
  const text = rowText(rows[0]!, ctx);
  return [
    plainText(text.title),
    ...text.lines.flatMap((l) => [plainText(l.segments), l.excerpt]),
    text.excerpt,
    moreText(text.more),
  ].filter((x) => x != null);
}

/** Each kind that exists, with what it needs: [kind, meta, row]. Made by Karan unless `actor` says so. */
const HOME = { projectName: 'Home setup' };
const T = 'Buy router';
const KINDS: [InboxType, InboxMeta & { actor?: null }, string[]][] = [
  ['assigned', {}, [T, 'Karan assigned you']],
  ['assigned', { actor: null, ruleName: 'Auto' }, [T, 'Automation "Auto" assigned you']],
  ['unassigned', {}, [T, 'Karan unassigned you']],
  ['unassigned_self', {}, [T, 'Karan unassigned themselves']],
  ['mentioned', {}, [T, 'Karan mentioned you']],
  ['replied', {}, [T, 'Karan replied to you']],
  ['commented', {}, [T, 'Karan commented']],
  ['status_moved', { statusName: 'Doing' }, [T, 'Karan moved this to Doing']],
  [
    'status_moved',
    { actor: null, ruleName: 'Auto', statusName: 'Doing' },
    [T, 'Automation "Auto" moved this to Doing'],
  ],
  ['completed', {}, [T, 'Karan completed this']],
  ['completed', { approved: true }, [T, 'Karan approved this']],
  ['completed', { actor: null, ruleName: 'Auto' }, [T, 'Automation "Auto" completed this']],
  ['added_to_project', {}, ['Karan added you to Home setup']],
  ['role_changed', { role: 'viewer' }, ['Karan made you a Viewer in Home setup']],
  ['removed_from_project', {}, ['Karan removed you from Home setup']],
  ['member_left', {}, ['Karan left Home setup']],
  ['owner_transferred', {}, ['Karan made you the owner of Home setup']],
  ['person_joined', { personId: 'r' }, [T, 'Rajesh joined Karyavali and can now see this']],
  [
    'person_joined',
    { personId: 'r', taskTitle: null },
    ['Rajesh joined Karyavali and joined Home setup'],
  ],
  ['due_reminder', { reminderKind: 'due_today' }, [T, 'Due today']],
  ['due_reminder', { reminderKind: 'due_tomorrow' }, [T, 'Due tomorrow']],
  ['due_reminder', { reminderKind: 'due_at_time', dueAtMs: NOW }, [T, 'Due at 5:30 PM']],
  ['number_changed', { contactName: 'Rajesh' }, ["Rajesh's number changed. Review"]],
  [
    'mirror_frozen',
    { frozenReason: 'deleted' },
    [T, 'This stopped updating: the original was deleted'],
  ],
  [
    'mirror_frozen',
    { frozenReason: 'no_access' },
    [T, 'This stopped updating: you can no longer see the original'],
  ],
  ['moved_project', { toProjectName: 'Garden' }, [T, 'Karan moved this to Garden']],
  ['daily_summary', { dueToday: 2, overdue: 1 }, ['Your day: 2 due today, 1 overdue']],
  [
    'rule_paused',
    { ruleName: 'Auto', pausedLabel: 'a tag was deleted' },
    ['The rule "Auto" in Home setup paused: a tag was deleted'],
  ],
  ['import_assigned', { written: 4 }, ['Karan imported 4 tasks assigned to you into Home setup']],
  ['import_done', { written: 12 }, ['Import finished: 12 tasks in Home setup']],
  [
    'import_stopped',
    { written: 3, total: 9 },
    ['The import into Home setup stopped. 3 of 9 tasks were added.'],
  ],
  ['nudged', {}, [T, 'Karan nudged you']],
  ['nudged', { toApprove: true }, [T, 'Karan nudged you to approve this']],
  ['nudged_tasks', { taskCount: 3 }, ['Karan nudged you about 3 tasks in Home setup']],
  ['nudged_tasks', { taskCount: 1 }, [T, 'Karan nudged you']],
  ['nudged_tasks', { taskCount: 1, toApprove: true }, [T, 'Karan nudged you to approve this']],
  ['status_moved_tasks', { taskCount: 3, statusName: 'Doing' }, ['Karan moved 3 tasks to Doing']],
  ['completed_tasks', { taskCount: 3 }, ['Karan completed 3 tasks']],
  ['assigned_tasks', { taskCount: 3 }, ['Karan assigned you 3 tasks']],
  ['unassigned_tasks', { taskCount: 3 }, ['Karan unassigned you from 3 tasks']],
  ['unassigned_self_tasks', { taskCount: 3 }, ['Karan unassigned themselves from 3 tasks']],
  ['moved_tasks', { taskCount: 3, toProjectName: 'Garden' }, ['Karan moved 3 tasks to Garden']],
  ['bulk_job_done', { taskCount: 3 }, ['Moved 3 tasks to Home setup']],
  ['approval_asked', {}, [T, 'Karan finished this. Approve?']],
  [
    'approval_asked_tasks',
    { taskCount: 3 },
    ['Karan finished 3 tasks. They wait for your approval'],
  ],
  ['approver_changed', {}, [T, 'Waiting for your approval']],
  ['approver_changed', { taskTitle: null }, ['You now approve tasks in Home setup']],
  ['sent_back', {}, [T, 'Karan sent this back']],
  // A kind newer than this version: the name of the task, or of the project.
  ['from_the_future' as InboxType, {}, [T]],
  ['from_the_future' as InboxType, { taskTitle: null }, ['Home setup']],
  ['from_the_future' as InboxType, { taskTitle: null, projectName: null }, ['A project']],
  // Written without a title.
  ['nudged', { taskTitle: null }, ['A task', 'Karan nudged you']],
];

/** Kinds about several tasks or a project have no task in their doc. */
const made = ([type, { actor, ...more }]: (typeof KINDS)[number], over: Partial<InboxDoc> = {}) => {
  const meta = { taskTitle: T, ...HOME, ...more };
  return item({
    type,
    actorIds: actor === null ? [] : ['k'],
    meta,
    last: { type, actorId: actor === null ? null : 'k', meta },
    ...over,
  });
};

describe('what a row says (KD-104): the task, then what happened', () => {
  afterEach(() => useLocaleStore.setState({ locale: 'en' }));

  it('covers every kind', () => {
    const covered = new Set(KINDS.map(([type]) => type));
    expect(INBOX_TYPES.filter((type) => !covered.has(type))).toEqual([]);
    expect(INBOX_TYPES).toHaveLength(36);
  });

  it.each(KINDS)('%s %j', (...kind) => {
    expect(read(made(kind))).toEqual(kind[2]);
  });

  it.each(['hi', 'fr', 'de'] as const)('every kind reads in %s as well', (locale) => {
    const english = KINDS.map((kind) => read(made(kind)).at(-1));
    useLocaleStore.setState({ locale });
    KINDS.forEach((kind, i) => {
      const row = read(made(kind));
      expect(row).toHaveLength(kind[2].length);
      expect(row.join()).not.toMatch(/[{}]/);
      if (INBOX_TYPES.includes(kind[0])) expect(row.at(-1)).not.toBe(english[i]);
      // The task is named once: as the title.
      if (kind[2][0] === T) expect(row.join().split(T)).toHaveLength(2);
    });
  });
});

describe('one row per task (KD-104)', () => {
  const ago = (minutes: number) => ({ createdAt: at(NOW - minutes * 60_000) });
  const nudge = (id: string, minutes: number, actor = 'k') =>
    item({
      type: 'nudged',
      id,
      actorIds: [actor],
      last: { type: 'nudged', actorId: actor, meta: {} },
      ...ago(minutes),
    });
  const mention = (over: Partial<InboxDoc> = {}) =>
    item({ type: 'mentioned', id: 'm', excerpt: 'Which one?', commentId: 'c1', ...over });

  it('shows the newest two things, then how many more', () => {
    const assigned = item({ type: 'assigned', id: 'a' });
    const due = item({ type: 'due_reminder', id: 'd', meta: { taskTitle: T } });
    expect(read(nudge('n', 1), mention(), assigned)).toEqual([
      T,
      'Karan nudged you',
      'Karan mentioned you',
      '“Which one?”',
      'and 1 more',
    ]);
    expect(read(nudge('n', 1), mention(), assigned, due).at(-1)).toBe('and 2 more');
    expect(read(nudge('n', 1), mention())).toHaveLength(4);
  });

  it('counts the same thing by the same person, also with something in between', () => {
    expect(read(nudge('1', 1), nudge('2', 2), nudge('3', 3))).toEqual([
      T,
      'Karan nudged you · 3 times',
    ]);
    expect(read(nudge('1', 1), mention(), nudge('2', 9))).toEqual([
      T,
      'Karan nudged you · 2 times',
      'Karan mentioned you',
      '“Which one?”',
    ]);
    expect(read(nudge('1', 1), nudge('2', 2, 'a'))).toEqual([
      T,
      'Karan nudged you',
      'Amit nudged you',
    ]);
  });

  it('quotes only the newest comment, under its own sentence', () => {
    const reply = item({ type: 'replied', id: 'r', excerpt: 'Yes' });
    expect(read(nudge('1', 1), reply, mention())).toEqual([
      T,
      'Karan nudged you',
      'Karan replied to you',
      '“Yes”',
      'and 1 more',
    ]);
    expect(read(reply, mention())).toEqual([
      T,
      'Karan replied to you',
      '“Yes”',
      'Karan mentioned you',
    ]);
  });

  it('reads what the server merged: comments by people, other kinds by the newest', () => {
    const many = item({ type: 'commented', count: 4, actorIds: ['a', 'p', 'r'], excerpt: 'ok' });
    expect(read(many)).toEqual([T, 'Amit and 2 others commented', '“ok”']);
    const two = item({ type: 'commented', count: 2, actorIds: ['a', 'p'] });
    expect(read(two)).toEqual([T, 'Amit and Priya commented']);
    expect(read(item({ type: 'commented', count: 2 }))).toEqual([T, 'Karan commented · 2 times']);
    const mixed = item({
      type: 'status_moved',
      types: ['commented', 'status_moved'],
      count: 3,
      actorIds: ['a', 'p'],
      // Someone else's words: not under "Amit moved this".
      excerpt: 'ok',
      last: { type: 'status_moved', actorId: 'a', meta: { statusName: 'Done' } },
    });
    expect(read(mixed)).toEqual([T, 'Amit moved this to Done', 'and 2 more']);
    expect(read(nudge('1', 1), mention(), mixed).at(-1)).toBe('and 3 more');
    const spoke = { ...mixed, last: { type: 'commented', actorId: 'p', meta: {} } } as InboxDoc;
    expect(read(spoke)).toEqual([T, 'Priya commented', '“ok”', 'and 2 more']);
  });

  it('is unread while any of it is, and opens at the newest comment', () => {
    const readAt = at(NOW);
    const [row] = mergeByTask([{ ...nudge('1', 1), readAt }, mention()]);
    expect(row).toMatchObject({ id: '1', readAt: null });
    expect(unreadIds(row!.parts)).toEqual(['m']);
    expect(targetOf(row!)).toMatchObject({ kind: 'task', taskId: 't1', commentId: 'c1' });
    const [done] = mergeByTask([{ ...nudge('1', 1), readAt }, mention({ readAt })]);
    expect(done!.readAt).toBe(readAt);
    // Moved since: the comment's old place is gone.
    const moved = item({ type: 'moved_project', id: 'x', projectId: 'p2' });
    expect(targetOf(mergeByTask([moved, mention()])[0]!)).toMatchObject({
      projectId: 'p2',
      commentId: null,
    });
  });

  it('merges within a day, never other tasks, lists or projects', () => {
    const other = item({ type: 'nudged', id: 'o', taskId: 't2' });
    const list = (id: string) => item({ type: 'assigned_tasks', id, taskId: null });
    const added = (id: string) => item({ type: 'added_to_project', id, taskId: null });
    const rows = [
      nudge('1', 1),
      other,
      list('l1'),
      mention(),
      list('l2'),
      added('p1'),
      added('p2'),
      nudge('old', 24 * 60),
    ];
    expect(inboxSections(rows, NOW).map((s) => s.data.map((r) => r.id))).toEqual([
      ['1', 'o', 'l1', 'l2', 'p1', 'p2'],
      ['old'],
    ]);
  });
});

describe('sentences (16.3)', () => {
  it('marks names and titles bold', () => {
    const s = segmentsOf('{actor} assigned you {task}', { actor: 'Karan', task: 'Buy router' });
    expect(s).toEqual([
      { text: 'Karan', bold: true },
      { text: ' assigned you ', bold: false },
      { text: 'Buy router', bold: true },
    ]);
  });

  it('KD-29: a comment excerpt written before the server stripped markdown shows no syntax', () => {
    const old = item({ type: 'commented', excerpt: '## Done **all** of `it` [PR](https://x.org)' });
    expect(read(old).at(-1)).toBe('“Done all of it PR”');
    expect(read(item({ type: 'mentioned', excerpt: '2 * 3 * 4' })).at(-1)).toBe('“2 * 3 * 4”');
  });

  it('pictures the latest person with what they did, or a tile when no person did it', () => {
    const many = item({
      type: 'commented',
      actorIds: ['a', 'p', 'r'],
      last: { type: 'commented', actorId: 'a', meta: {} },
    });
    expect(rowPicture(many)).toEqual({ actorId: 'a', icon: 'comment' });
    expect(rowPicture(item({ type: 'assigned' }))).toEqual({ actorId: 'k', icon: 'assigned' });
    const byRule = item({
      type: 'assigned',
      actorIds: [],
      meta: { taskTitle: 'Buy milk', ruleName: 'Weekly shop' },
      last: { type: 'assigned', actorId: null, meta: {} },
    });
    expect(rowPicture(byRule)).toEqual({ actorId: null, icon: 'rule' });
    // The app's own rows, also where they know a person.
    for (const [type, icon] of [
      ['due_reminder', 'bell'],
      ['number_changed', 'phone'],
      ['daily_summary', 'sun'],
      ['import_done', 'file'],
      ['import_stopped', 'file'],
      ['rule_paused', 'rule'],
      ['bulk_job_done', 'check'],
    ] as const)
      expect(rowPicture(item({ type, meta: { personId: 'r' } }))).toEqual({ actorId: null, icon });
    expect(rowPicture(item({ type: 'person_joined', meta: { personId: 'r' } }))).toEqual({
      actorId: 'r',
      icon: 'person',
    });
  });

  it('has a picture for every kind, and a bell for one this version does not know', () => {
    for (const type of INBOX_TYPES) expect(rowPicture(item({ type })).icon).toBeTruthy();
    expect(rowPicture(item({ type: 'from_the_future' as InboxType }))).toEqual({
      actorId: null,
      icon: 'bell',
    });
  });

  it('cuts long names, never what happened', () => {
    const long = 'x'.repeat(500);
    expect(clipName(long)).toHaveLength(NAME_LIMIT);
    expect(clipName('Buy router')).toBe('Buy router');
    expect(clipName(`${'word '.repeat(30)}`)).toMatch(/ word…$/);
    const asked = item({ type: 'added_to_project', taskId: null, meta: { projectName: long } });
    const title = clipNames(rowText(mergeByTask([asked])[0]!, ctx).title);
    expect(plainText(title)).toMatch(/^Karan added you to x{59}…$/);
  });

  it('keeps only the newest daily summary full', () => {
    const rows = [
      item({ id: 'd3', type: 'daily_summary' }),
      item({ id: 'a', type: 'assigned' }),
      item({ id: 'd2', type: 'daily_summary' }),
      item({ id: 'd1', type: 'daily_summary' }),
    ];
    expect([...olderSummaryIds(rows)]).toEqual(['d2', 'd1']);
    expect(olderSummaryIds(rows.slice(0, 2)).size).toBe(0);
  });
});

describe('targets (12.3 tap rules)', () => {
  it('opens tasks, projects and P8', () => {
    expect(targetOf(item({ type: 'commented', commentId: 'c1' }))).toEqual({
      kind: 'task',
      projectId: 'p1',
      taskId: 't1',
      commentId: 'c1',
    });
    expect(targetOf(item({ type: 'added_to_project', taskId: null }))).toEqual({
      kind: 'project',
      projectId: 'p1',
    });
    expect(targetOf(item({ type: 'removed_from_project' }))).toEqual({
      kind: 'project',
      projectId: 'p1',
    });
    expect(
      targetOf(
        item({
          type: 'number_changed',
          projectId: null,
          taskId: null,
          meta: { personId: 'r', oldPhoneE164: '+911', newPhoneE164: '+912', contactName: 'R' },
        }),
      ),
    ).toMatchObject({ kind: 'number', personId: 'r', newPhoneE164: '+912' });
    expect(targetOf(item({ type: 'assigned', projectId: null, taskId: null }))).toEqual({
      kind: 'none',
    });
  });

  it('filters mentions and lists unread ids', () => {
    expect(matchesFilter({ type: 'replied' }, 'mentions')).toBe(true);
    expect(matchesFilter({ type: 'commented' }, 'mentions')).toBe(false);
    expect(matchesFilter({ type: 'commented' }, 'all')).toBe(true);
    expect(
      unreadIds([
        { id: 'a', readAt: null },
        { id: 'b', readAt: at(1) },
      ]),
    ).toEqual(['a']);
  });
});

describe('days and times', () => {
  const yesterday = new Date(2026, 11, 4, 20, 0).getTime();
  const monday = new Date(2026, 11, 1, 9, 0).getTime();
  const lastYear = new Date(2025, 10, 3, 9, 0).getTime();

  it('titles day sections', () => {
    expect(dayTitle(NOW - 1000, NOW)).toBe('Today');
    expect(dayTitle(yesterday, NOW)).toBe('Yesterday');
    expect(dayTitle(monday, NOW)).toBe('Tue 1 Dec');
    expect(dayTitle(lastYear, NOW)).toBe('Mon 3 Nov 2025');
    expect(dayKey(monday)).toBe('2026-12-01');
  });

  it('formats relative and spoken times', () => {
    expect(relativeTime(NOW - 10_000, NOW)).toBe('Now');
    expect(relativeTime(NOW - 2 * 60_000, NOW)).toBe('2m');
    expect(relativeTime(NOW - 3 * 3_600_000, NOW)).toBe('3h');
    expect(relativeTime(yesterday, NOW)).toBe('Yesterday');
    expect(relativeTime(monday, NOW)).toBe('Tue');
    expect(relativeTime(new Date(2026, 10, 3).getTime(), NOW)).toBe('3 Nov');
    expect(spokenTime(NOW - 2 * 60_000, NOW)).toBe('2 minutes ago');
    expect(spokenTime(NOW - 60_000, NOW)).toBe('1 minute ago');
    expect(spokenTime(NOW - 3_600_000, NOW)).toBe('1 hour ago');
  });

  it('groups rows into day sections in order', () => {
    const rows = [
      item({ type: 'assigned', id: '1', createdAt: at(NOW - 1000) }),
      item({ type: 'assigned', id: '2', createdAt: at(NOW - 2000) }),
      item({ type: 'assigned', id: '3', createdAt: at(yesterday) }),
    ];
    const sections = daySections(rows, NOW);
    expect(sections.map((s) => [s.title, s.data.length])).toEqual([
      ['Today', 2],
      ['Yesterday', 1],
    ]);
  });

  it('builds the screen-reader label', () => {
    const label = (...docs: InboxDoc[]) =>
      rowLabel({
        unread: true,
        text: rowText(mergeByTask(docs)[0]!, ctx),
        projectName: 'Home setup',
        spoken: '2 minutes ago',
      });
    const assigned = item({ type: 'assigned', id: 'a' });
    expect(label(assigned)).toBe(
      'Unread. Buy router. Karan assigned you. Home setup. 2 minutes ago.',
    );
    const asked = item({ type: 'approval_asked', id: 'q' });
    // Decided: it does not ask any more.
    expect(
      rowLabel({
        unread: false,
        text: rowText(mergeByTask([asked])[0]!, { ...ctx, decided: true }),
        projectName: null,
        spoken: 'just now',
      }),
    ).toBe('Buy router. Karan finished this. Just now.');
    const mention = item({ type: 'mentioned', id: 'm', excerpt: 'This one?' });
    expect(label(asked, mention, assigned)).toBe(
      'Unread. Buy router. Karan finished this. Approve? Karan mentioned you. “This one?” and 1 more. Home setup. 2 minutes ago.',
    );
  });
});

describe('welcome card (12.13)', () => {
  it('is built from items before sign-up, three lines then "more"', () => {
    const rows = [
      item({
        type: 'added_to_project',
        id: '1',
        actorIds: ['k'],
        meta: { projectName: 'Home setup' },
      }),
      item({ type: 'assigned', id: '2', actorIds: ['a'] }),
      item({ type: 'mentioned', id: '3', actorIds: ['k'], meta: { taskTitle: 'Fix tap' } }),
      item({ type: 'assigned', id: '4', actorIds: ['k'] }),
      item({ type: 'commented', id: '5', actorIds: ['p'] }),
    ];
    const model = welcomeModel(rows, ctx);
    expect(model?.title).toBe('2 people shared work with you');
    expect(model?.lines.map(plainText)).toEqual([
      'Karan added you to Home setup',
      'Amit assigned you Buy router',
      'Karan mentioned you on Fix tap',
    ]);
    expect(model?.more).toBe('and 2 more in your Inbox');
  });

  it('names the rule that assigned a task, also in another language', () => {
    const byRule = item({
      type: 'assigned',
      actorIds: [],
      meta: { taskTitle: 'Buy milk', ruleName: 'Weekly shop' },
    });
    const line = () => plainText(welcomeModel([byRule], ctx)!.lines[0]!);
    expect(line()).toBe('Automation "Weekly shop" assigned you Buy milk');
    useLocaleStore.setState({ locale: 'de' });
    expect(line()).toBe('Automatisierung „Weekly shop“ hat dir Buy milk zugewiesen');
    useLocaleStore.setState({ locale: 'en' });
  });

  it('names one person and is absent without work', () => {
    expect(welcomeModel([item({ type: 'assigned' })], ctx)?.title).toBe(
      'Karan shared work with you',
    );
    expect(welcomeModel([item({ type: 'commented' })], ctx)).toBeNull();
  });
});

describe('M3 sentences (16.3)', () => {
  const say = (type: InboxType, meta: Record<string, unknown>) =>
    plainText(eventSegments(type, 'k', { taskTitle: 'Buy router', ...meta }, ctx));

  it('daily summary leaves out parts at zero', () => {
    expect(say('daily_summary', { dueToday: 3, overdue: 2, updates: 0 })).toBe(
      'Your day: 3 due today, 2 overdue',
    );
    expect(dailyCounts({ updates: 5 })).toBe('5 updates yesterday');
    expect(dailyCounts({ overdue: 1, approvals: 2, updates: 5 })).toBe(
      '1 overdue, 2 to approve, 5 updates yesterday',
    );
    const segs = eventSegments('daily_summary', null, { dueToday: 1 }, ctx);
    expect(segs[0]).toEqual({ text: 'Your day', bold: true });
  });
});

describe('KD-39 nudge', () => {
  it('opens the task', () => {
    expect(
      targetOf({
        id: 'i1',
        type: 'nudged',
        projectId: 'p1',
        taskId: 't1',
        commentId: null,
        meta: { taskTitle: 'Buy router' },
      }),
    ).toMatchObject({ kind: 'task', projectId: 'p1', taskId: 't1' });
  });
});

describe('KD-49 nudge about several tasks', () => {
  const row = (meta: Record<string, unknown>, taskId: string | null = null) => ({
    id: 'i1',
    type: 'nudged_tasks' as const,
    projectId: 'p1',
    taskId,
    commentId: null,
    meta,
  });

  it('reads one row per person: "about {n} tasks in {project}"', () => {
    const many = eventSegments('nudged_tasks', 'k', { projectName: 'Home', taskCount: 3 }, ctx);
    expect(plainText(many)).toBe('Karan nudged you about 3 tasks in Home');
    expect(many.filter((s) => s.bold).map((s) => s.text)).toEqual(['Karan', 'Home']);
  });

  it('opens your tasks in the project, My Tasks when you are only assigned, or the one task', () => {
    expect(targetOf(row({ taskCount: 3, taskOnly: false }))).toEqual({
      kind: 'project-mine',
      projectId: 'p1',
    });
    expect(targetOf(row({ taskCount: 3, taskOnly: true }))).toEqual({ kind: 'my-tasks' });
    expect(targetOf(row({ taskCount: 1, taskOnly: true }, 't1'))).toMatchObject({
      kind: 'task',
      projectId: 'p1',
      taskId: 't1',
    });
  });

  it('opens the list of the selected tasks, also of one project (KD-61)', () => {
    const list = { kind: 'task-list', itemId: 'i1' };
    expect(targetOf({ ...row({ taskCount: 3, taskList: true }), projectId: null })).toEqual(list);
    expect(targetOf(row({ taskCount: 3, taskList: true, taskOnly: false }))).toEqual(list);
    const text = (meta: Record<string, unknown>) =>
      plainText(eventSegments('nudged_tasks', 'k', { taskCount: 3, taskList: true, ...meta }, ctx));
    expect(text({ projectName: null })).toBe('Karan nudged you about 3 tasks');
    expect(text({ projectName: 'Home' })).toBe('Karan nudged you about 3 tasks in Home');
  });
});

describe('KD-91 for approvers', () => {
  const says = (type: 'nudged' | 'nudged_tasks', meta: Record<string, unknown>) =>
    plainText(eventSegments(type, 'k', { taskTitle: 'Paint', toApprove: true, ...meta }, ctx));
  it('a nudge says that it is about approving', () => {
    expect(says('nudged', {})).toBe('Karan nudged you to approve this');
    expect(says('nudged_tasks', { taskCount: 3, projectName: 'Home' })).toBe(
      'Karan nudged you to approve 3 tasks',
    );
  });
  it('the summary opens My Tasks, on what waits for you when that is all there is', () => {
    const opens = (meta: Record<string, unknown>) =>
      targetOf({
        id: 'd',
        type: 'daily_summary',
        projectId: null,
        taskId: null,
        commentId: null,
        meta,
      });
    expect(opens({ dueToday: 1, approvals: 2 })).toEqual({ kind: 'my-tasks' });
    expect(opens({ approvals: 2, updates: 1 })).toEqual({ kind: 'my-tasks', toApprove: true });
    expect(opens({ updates: 1 })).toEqual({ kind: 'none' });
  });
});

describe('KD-48 bulk changes', () => {
  it('reads one row per person and opens the list of those tasks', () => {
    const moved = eventSegments(
      'status_moved_tasks',
      'k',
      { taskCount: 12, statusName: 'Doing' },
      ctx,
    );
    expect(plainText(moved)).toBe('Karan moved 12 tasks to Doing');
    expect(plainText(eventSegments('status_moved_tasks', 'k', { taskCount: 3 }, ctx))).toBe(
      'Karan changed the Status of 3 tasks',
    );
    expect(plainText(eventSegments('completed_tasks', 'k', { taskCount: 1200 }, ctx))).toBe(
      'Karan completed 1,200 tasks',
    );
    const people = [
      ['assigned_tasks', {}, 'Karan assigned you 3 tasks'],
      ['unassigned_tasks', {}, 'Karan unassigned you from 3 tasks'],
      ['unassigned_tasks', { mixed: true }, 'Karan changed the assignees of 3 tasks'],
      ['unassigned_self_tasks', {}, 'Karan unassigned themselves from 3 tasks'],
    ] as const;
    for (const [type, meta, text] of people)
      expect(plainText(eventSegments(type, 'k', { taskCount: 3, ...meta }, ctx))).toBe(text);
    expect(
      targetOf({
        id: 'i9',
        type: 'completed_tasks',
        projectId: 'p1',
        taskId: null,
        commentId: null,
        meta: {},
      }),
    ).toEqual({ kind: 'task-list', itemId: 'i9' });
  });
});

describe('M4 sentences (16.3)', () => {
  const say = (type: InboxType, meta: Record<string, unknown>, actor: string | null = 'k') =>
    plainText(eventSegments(type, actor, { projectName: 'Home', ...meta }, ctx));

  it('rules and imports', () => {
    expect(
      say('rule_paused', { ruleName: 'Auto', pausedLabel: 'the tag Urgent was deleted' }),
    ).toBe('The rule "Auto" in Home paused: the tag Urgent was deleted');
    expect(say('import_done', { written: 12, skipped: 2 })).toBe(
      'Import finished: 12 tasks in Home, 2 rows skipped',
    );
    expect(say('import_stopped', { written: 3, total: 9 })).toBe(
      'The import into Home stopped. 3 of 9 tasks were added.',
    );
    expect(say('import_assigned', { written: 4 })).toBe(
      'Karan imported 4 tasks assigned to you into Home',
    );
  });
});

describe('KD-62 moving many tasks', () => {
  const say = (type: InboxType, actor: string | null, meta: InboxMeta) =>
    plainText(eventSegments(type, actor, meta, ctx));

  it('tells people where their tasks went, and the mover how it ended', () => {
    const to = { projectName: 'Office', toProjectName: 'Garden' };
    expect(say('moved_tasks', 'k', { taskCount: 12, ...to })).toBe(
      'Karan moved 12 tasks to Garden',
    );
    const mine = { projectName: 'Garden', failedCount: 0 };
    expect(say('bulk_job_done', null, { ...mine, taskCount: 1200 })).toBe(
      'Moved 1,200 tasks to Garden',
    );
    expect(say('bulk_job_done', null, { ...mine, taskCount: 1 })).toBe('Moved 1 task to Garden');
    expect(say('bulk_job_done', null, { ...mine, taskCount: 247, failedCount: 3 })).toBe(
      'Moved 247 of 250 tasks to Garden',
    );
    // KD-63: the same row for copies and Linked tasks.
    const some = { ...mine, taskCount: 247, failedCount: 3 };
    expect(say('bulk_job_done', null, { ...mine, jobAction: 'copy', taskCount: 1 })).toBe(
      'Copied 1 task to Garden',
    );
    expect(say('bulk_job_done', null, { ...some, jobAction: 'copy' })).toBe(
      'Copied 247 of 250 tasks to Garden',
    );
    expect(say('bulk_job_done', null, { ...mine, jobAction: 'link', taskCount: 12 })).toBe(
      'Added 12 tasks to Garden',
    );
    expect(say('bulk_job_done', null, { ...some, jobAction: 'link' })).toBe(
      'Added 247 of 250 tasks to Garden',
    );
  });

  it('opens the tasks that could not be moved, else the project', () => {
    const row = { id: 'i1', type: 'bulk_job_done', projectId: 'B', taskId: null, commentId: null };
    expect(targetOf({ ...row, meta: { failedCount: 3 } } as never)).toEqual({
      kind: 'task-list',
      itemId: 'i1',
    });
    expect(targetOf({ ...row, meta: { failedCount: 0 } } as never)).toEqual({
      kind: 'project',
      projectId: 'B',
    });
  });
});

describe('approval (KD-94)', () => {
  const say = (type: InboxType, meta: InboxMeta) => plainText(eventSegments(type, 'k', meta, ctx));
  const base = { taskTitle: 'Buy router', projectName: 'Home setup' };
  it.each<[InboxType, InboxMeta, string[]]>([
    ['approval_asked', base, ['Karan', 'Approve?']],
    ['approval_asked_tasks', { taskCount: 3 }, ['Karan', '3']],
    ['sent_back', base, ['Karan', 'back']],
    ['completed', { ...base, approved: true }, ['Karan', 'approved']],
    ['completed_tasks', { taskCount: 4, approved: true }, ['approved', '4']],
    ['approver_changed', base, ['Waiting']],
    ['approver_changed', { projectName: 'Home setup' }, ['Home setup']],
    ['approver_changed', { projectName: 'Home setup', projectCount: 4 }, ['Home setup', '3']],
    ['approver_changed', { projectName: 'Home setup', taskCount: 2 }, ['Home setup', '2']],
    ['approver_changed', { projectName: 'Home setup', personId: 'r' }, ['Rajesh', 'Home setup']],
    [
      'approver_changed',
      { projectName: 'Home setup', personId: 'r', taskCount: 2 },
      ['Rajesh', 'Home setup', '2'],
    ],
  ])('%s %j', (type, meta, parts) => {
    const text = say(type, meta);
    for (const part of parts) expect(text).toContain(part);
    expect(text).not.toMatch(/[{}]/);
  });

  it('a list of tasks opens the list, one task opens the task', () => {
    const lists = item({ type: 'approval_asked_tasks', taskId: null });
    expect(targetOf(lists)).toEqual({ kind: 'task-list', itemId: 'i1' });
    expect(targetOf(item({ type: 'approval_asked' }))).toMatchObject({ kind: 'task' });
  });
});
