/**
 * M2b pure decisions: task and comment notification plans (recipients,
 * dedup, never the actor, visibility), Inbox row merging, push texts,
 * person-joined summaries, number-change task updates and History.
 */
import { describe, expect, it } from 'vitest';
import { defaultColumns } from '@karyavali/shared';
import {
  canSeeTask,
  commentExcerpt,
  formatDueText,
  formatTime,
  mergeRow,
  planCommentEvents,
  planJoinedEvents,
  planTaskNotifications,
  pushText,
  strongestPerRecipient,
  type NotifyEvent,
  type TaskNotifyContext,
} from '../../src/notify/plan';
import { planCommentNotifications } from '../../src/collab/plan';
import { diffTask } from '../../src/audit/diff';
import { reassignTaskUpdate } from '../../src/people/reassign';
import { attachmentObjects, diffAttachment } from '../../src/attachments/service';

const columns = defaultColumns();
const columnOf = (id: unknown) => {
  const c = columns.find((x) => x.id === id);
  if (c) return { name: c.name, category: c.category, deleted: false };
  if (id === 'gone') return { name: 'Old', category: 'open', deleted: true };
  return { name: null, category: null, deleted: false };
};

function ctx(o: Partial<TaskNotifyContext> = {}): TaskNotifyContext {
  return {
    projectId: 'p',
    taskId: 't',
    actorId: 'alice',
    memberIds: ['alice', 'bob'],
    commenterIds: [],
    columnOf,
    meta: { taskTitle: 'Buy router', projectName: 'Home' },
    ...o,
  };
}

function task(o: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Buy router',
    columnId: 'todo',
    statusCategory: 'open',
    assigneeIds: [] as string[],
    responsibleIds: ['alice'],
    creatorId: 'alice',
    archived: false,
    deletedAt: null,
    ...o,
  };
}

const byRecipient = (events: NotifyEvent[]) =>
  Object.fromEntries(events.map((e) => [e.recipientId, e.type]));

describe('planTaskNotifications', () => {
  it('assigns on create and on change, never the actor', () => {
    expect(
      byRecipient(planTaskNotifications(null, task({ assigneeIds: ['alice', 'carol'] }), ctx())),
    ).toEqual({ carol: 'assigned' });
    const b = task({ assigneeIds: ['bob'] });
    const a = task({ assigneeIds: ['bob', 'carol'] });
    expect(byRecipient(planTaskNotifications(b, a, ctx()))).toEqual({ carol: 'assigned' });
  });

  it('unassigned goes to the removed person (Inbox only); self-unassign to the creator', () => {
    const b = task({ assigneeIds: ['bob', 'carol'] });
    expect(byRecipient(planTaskNotifications(b, task({ assigneeIds: ['bob'] }), ctx()))).toEqual({
      carol: 'unassigned',
    });
    expect(
      byRecipient(
        planTaskNotifications(b, task({ assigneeIds: ['bob'] }), ctx({ actorId: 'carol' })),
      ),
    ).toEqual({ alice: 'unassigned_self' });
    // Removed from the project with "unassign": no unassigned rows (they get "removed").
    const note = { code: 'member_removed', at: 1 };
    expect(
      planTaskNotifications(b, task({ assigneeIds: ['bob'], serverNote: note }), ctx()),
    ).toEqual([]);
  });

  it('status moves go to the #7 set; a move into Done is Completed only', () => {
    const b = task({ assigneeIds: ['bob'], creatorId: 'carol', responsibleIds: ['bob'] });
    const moved = task({ ...b, columnId: 'doing', statusCategory: 'in_progress' });
    const r = planTaskNotifications(b, moved, ctx({ commenterIds: ['dan', 'alice'] }));
    // carol (creator) and dan (commenter) can't see it: not members, not assigned.
    expect(byRecipient(r)).toEqual({ bob: 'status_moved' });
    expect(r[0]?.meta.statusName).toBe('In progress');
    const done = task({ ...b, columnId: 'done', statusCategory: 'done' });
    const r2 = planTaskNotifications(b, done, ctx({ memberIds: ['alice', 'bob', 'carol'] }));
    expect(byRecipient(r2)).toEqual({ bob: 'completed', carol: 'completed' });
  });

  it('assignment beats status in the same write', () => {
    const b = task({ assigneeIds: [] });
    const a = task({ assigneeIds: ['bob'], columnId: 'doing', statusCategory: 'in_progress' });
    expect(byRecipient(planTaskNotifications(b, a, ctx()))).toEqual({ bob: 'assigned' });
  });

  it('stays quiet for deleted, archived, mirrors, restores, number changes and deleted Statuses', () => {
    const b = task({ assigneeIds: ['bob'] });
    expect(planTaskNotifications(b, task({ ...b, deletedAt: 1, columnId: 'done' }), ctx())).toEqual(
      [],
    );
    expect(planTaskNotifications(b, task({ ...b, archived: true }), ctx())).toEqual([]);
    expect(
      planTaskNotifications(null, task({ kind: 'mirror', assigneeIds: ['bob'] }), ctx()),
    ).toEqual([]);
    expect(
      planTaskNotifications(
        task({ ...b, deletedAt: 1 }),
        task({ ...b, assigneeIds: ['bob', 'carol'] }),
        ctx(),
      ),
    ).toEqual([]);
    const note = { code: 'number_changed', at: 1, fromPersonId: 'bob', toPersonId: 'bob2' };
    expect(
      planTaskNotifications(b, task({ assigneeIds: ['bob2'], serverNote: note }), ctx()),
    ).toEqual([]);
    expect(
      planTaskNotifications(
        task({ ...b, columnId: 'gone' }),
        task({ ...b, columnId: 'todo' }),
        ctx(),
      ),
    ).toEqual([]);
    // History-only edits.
    expect(planTaskNotifications(b, task({ ...b, title: 'New' }), ctx())).toEqual([]);
  });
});

describe('planCommentEvents', () => {
  const t = task({
    assigneeIds: ['bob', 'carol'],
    responsibleIds: ['bob', 'carol'],
    creatorId: 'alice',
  });
  const base = {
    projectId: 'p',
    taskId: 't',
    commentId: 'c1',
    task: t,
    memberIds: ['alice', 'bob'],
    excerpt: 'hi',
    meta: {},
  };

  it('mention > reply > comment, never the author, only people who can see the task', () => {
    const plan = planCommentNotifications({
      authorId: 'bob',
      assigneeIds: ['bob', 'carol'],
      creatorId: 'alice',
      mentionIds: ['carol', 'zed'],
      parentAuthorId: 'alice',
      previousCommenterIds: ['dan', 'alice'],
    });
    const events = planCommentEvents(plan, { ...base, actorId: 'bob' });
    expect(byRecipient(events)).toEqual({ carol: 'mentioned', alice: 'replied' });
    expect(events.every((e) => e.excerpt === 'hi' && e.commentId === 'c1')).toBe(true);
  });

  it('KD-77: someone assigned above the task hears about a mention, and nothing else', () => {
    const above = { ...base, task: { ...t, inheritedIds: ['zed'] }, actorId: 'bob' };
    const from = (o: object) =>
      byRecipient(planCommentEvents({ mentioned: [], repliedTo: null, others: [], ...o }, above));
    expect(from({ mentioned: ['zed', 'nobody'] })).toEqual({ zed: 'mentioned' });
    expect(from({ repliedTo: 'zed' })).toEqual({});
    expect(from({ others: ['zed'] })).toEqual({});
    expect(canSeeTask('zed', above.task, ['alice'])).toBe(false);
  });

  it('previous commenters who can see the task get "commented"', () => {
    const plan = planCommentNotifications({
      authorId: 'carol',
      assigneeIds: [],
      creatorId: null,
      mentionIds: [],
      parentAuthorId: null,
      previousCommenterIds: ['bob', 'carol'],
    });
    expect(byRecipient(planCommentEvents(plan, { ...base, actorId: 'carol' }))).toEqual({
      bob: 'commented',
    });
  });

  it('visibility and dedup helpers', () => {
    expect(canSeeTask('carol', t, [])).toBe(true);
    expect(canSeeTask('zed', t, ['zed'])).toBe(true);
    expect(canSeeTask('zed', t, [])).toBe(false);
    const ev = (recipientId: string, type: NotifyEvent['type']): NotifyEvent => ({
      type,
      recipientId,
      actorId: 'a',
      projectId: 'p',
      taskId: 't',
      meta: {},
    });
    expect(
      byRecipient(
        strongestPerRecipient([
          ev('x', 'status_moved'),
          ev('x', 'mentioned'),
          ev('x', 'commented'),
        ]),
      ),
    ).toEqual({ x: 'mentioned' });
  });
});

describe('mergeRow', () => {
  it('adds an event to a row: latest actor first, distinct types, count, excerpt', () => {
    const row = {
      type: 'commented',
      types: ['commented'],
      count: 1,
      actorIds: ['amit'],
      commentId: 'c1',
      excerpt: 'first',
      meta: { taskTitle: 'Buy router' },
      eventIds: ['e1'],
    };
    const merged = mergeRow(
      row,
      { type: 'status_moved', actorId: 'amit', meta: { statusName: 'Done' } },
      'e2',
    );
    expect(merged).toMatchObject({
      type: 'status_moved',
      types: ['commented', 'status_moved'],
      count: 2,
      actorIds: ['amit'],
      commentId: 'c1',
      excerpt: 'first',
      meta: { taskTitle: 'Buy router', statusName: 'Done' },
      last: { type: 'status_moved', actorId: 'amit', meta: { statusName: 'Done' } },
      eventIds: ['e1', 'e2'],
    });
    const again = mergeRow(
      merged,
      { type: 'commented', actorId: 'ravi', commentId: 'c2', excerpt: 'second', meta: {} },
      'e3',
    );
    expect(again.actorIds).toEqual(['ravi', 'amit']);
    expect(again.excerpt).toBe('second');
    expect(again.count).toBe(3);
  });
});

describe('commentExcerpt (KD-29)', () => {
  const names = new Map([['amit', 'Amit']]);
  const nameOf = (id: string) => names.get(id);

  it('strips the markdown, keeps mentions as names, one line', () => {
    const body =
      'Claude: fixed.\n\n### What changed\n- **Comments** show markdown, ask @{amit}\n1. `npm run check`';
    expect(commentExcerpt(body, nameOf)).toBe(
      'Claude: fixed. What changed Comments show markdown, ask @Amit 1. npm run check',
    );
  });

  it('push body of a markdown comment has no raw syntax', () => {
    const excerpt = commentExcerpt('## Done\n- [x] [link](https://example.com)', nameOf);
    expect(
      pushText({
        actorName: 'Karan',
        taskTitle: 'Buy router',
        projectName: 'Home',
        type: 'commented',
        excerpt,
      }),
    ).toEqual({ title: 'Karan commented on Buy router', body: '"Done link"' });
  });

  it('is null for an empty body (a comment with only files)', () => {
    expect(commentExcerpt('', nameOf)).toBeNull();
    expect(commentExcerpt('---', nameOf)).toBeNull();
  });
});

describe('pushText', () => {
  const common = { actorName: 'Karan', taskTitle: 'Buy router', projectName: 'Home' };
  it('follows the 16.3 table', () => {
    expect(pushText({ ...common, type: 'assigned', dueText: '5 Dec' })).toEqual({
      title: 'Karan assigned you a task',
      body: 'Buy router · Home · Due 5 Dec',
    });
    expect(pushText({ ...common, type: 'mentioned', excerpt: 'look @Amit' })).toEqual({
      title: 'Karan mentioned you',
      body: 'Buy router: "look @Amit"',
    });
    expect(pushText({ ...common, type: 'replied', excerpt: 'ok' })?.title).toBe(
      'Karan replied to you',
    );
    expect(pushText({ ...common, type: 'commented', excerpt: 'ok' })).toEqual({
      title: 'Karan commented on Buy router',
      body: '"ok"',
    });
    expect(pushText({ ...common, type: 'status_moved', statusName: 'Doing' })).toEqual({
      title: 'Karan moved Buy router to Doing',
      body: 'Home',
    });
    expect(pushText({ ...common, type: 'completed' })?.title).toBe('Karan completed Buy router');
    expect(
      pushText({ ...common, type: 'added_to_project', role: 'member', openTaskCount: 4 }),
    ).toEqual({ title: 'Karan added you to Home', body: "You're a Member. 4 open tasks." });
    expect(pushText({ ...common, type: 'owner_transferred' })?.body).toBe(
      'You now manage its members and settings.',
    );
    expect(pushText({ ...common, type: 'person_joined' })?.body).toBe(
      'They can now see Buy router.',
    );
    expect(pushText({ ...common, taskTitle: null, type: 'person_joined' })?.body).toBe(
      'They joined Home.',
    );
    expect(pushText({ ...common, type: 'due_reminder', reminderKind: 'due_tomorrow' })?.title).toBe(
      'Buy router is due tomorrow',
    );
    expect(
      pushText({
        ...common,
        type: 'due_reminder',
        reminderKind: 'due_at_time',
        reminderTime: '9:00 AM',
      })?.title,
    ).toBe('Buy router is due at 9:00 AM');
    // KD-39
    expect(pushText({ ...common, type: 'nudged', dueText: '5 Dec' })).toEqual({
      title: 'Karan nudged you',
      body: 'Buy router · Home · Due 5 Dec',
    });
    expect(pushText({ ...common, type: 'nudged', locale: 'hi' })?.title).toBe(
      'Karan ने आपको याद दिलाया',
    );
    expect(pushText({ ...common, type: 'nudged', locale: 'fr' })?.title).toBe(
      'Karan vous a relancé',
    );
    expect(pushText({ ...common, type: 'nudged', locale: 'de' })?.title).toBe(
      'Karan hat dich erinnert',
    );
    // KD-49: one push per person; one task reads like a KD-39 nudge.
    expect(pushText({ ...common, type: 'nudged_tasks', taskCount: 3 })).toEqual({
      title: 'Karan nudged you',
      body: '3 tasks in Home',
    });
    expect(pushText({ ...common, type: 'nudged_tasks', taskCount: 1 })).toEqual({
      title: 'Karan nudged you',
      body: 'Buy router · Home',
    });
    expect(pushText({ ...common, type: 'nudged_tasks', taskCount: 3, locale: 'hi' })?.body).toBe(
      'Home में 3 काम',
    );
    expect(pushText({ ...common, type: 'nudged_tasks', taskCount: 2, locale: 'fr' })?.body).toBe(
      '2 tâches dans Home',
    );
    expect(pushText({ ...common, type: 'nudged_tasks', taskCount: 2, locale: 'de' })?.body).toBe(
      '2 Aufgaben in Home',
    );
    // KD-61: tasks of several projects have no project to name.
    for (const [locale, body] of [
      ['en', '2 tasks'],
      ['hi', '2 काम'],
      ['fr', '2 tâches'],
      ['de', '2 Aufgaben'],
    ] as const)
      expect(
        pushText({ ...common, projectName: null, type: 'nudged_tasks', taskCount: 2, locale })
          ?.body,
      ).toBe(body);
    // KD-91: they wait for the recipient's approval.
    const approve = { ...common, toApprove: true };
    expect(pushText({ ...approve, type: 'nudged' })).toEqual({
      title: 'Karan nudged you',
      body: 'Buy router · Waiting for your approval · Home',
    });
    expect(pushText({ ...approve, type: 'nudged_tasks', taskCount: 3 })?.body).toBe(
      '3 tasks in Home · Waiting for your approval',
    );
    expect(pushText({ ...approve, type: 'nudged_tasks', taskCount: 1 })?.body).toBe(
      'Buy router · Waiting for your approval · Home',
    );
    expect(pushText({ ...common, type: 'unassigned' })).toBeNull();
    expect(pushText({ ...common, type: 'role_changed' })).toBeNull();
  });

  it('formats dates in the recipient zone', () => {
    const ms = Date.UTC(2026, 11, 5, 3, 30);
    expect(formatTime(ms, 'Asia/Kolkata')).toBe('9:00 AM');
    expect(formatDueText(ms, false, 'Asia/Kolkata')).toMatch(/5 Dec/);
    expect(formatTime(ms, 'Not/AZone')).toBe('3:30 AM');
  });
});

describe('planJoinedEvents', () => {
  it('counts the tasks of a row about many (KD-59)', () => {
    const row = {
      type: 'assigned_tasks',
      actorIds: ['karan'],
      projectId: 'p1',
      taskId: null,
      meta: { taskTitle: 'A', projectName: 'Home', taskCount: 6 },
    };
    const single = { ...row, type: 'assigned', taskId: 't9', meta: { taskTitle: 'Z' } };
    expect(planJoinedEvents('new', [row, single])).toEqual([
      expect.objectContaining({
        type: 'person_joined',
        recipientId: 'karan',
        projectId: 'p1',
        taskId: null,
        meta: expect.objectContaining({ taskTitle: 'A', taskCount: 7 }) as unknown,
      }),
    ]);
  });

  it('one summary per person who assigned or added them; projects win', () => {
    const items = [
      {
        type: 'assigned',
        actorIds: ['karan'],
        projectId: 'p1',
        taskId: 't1',
        meta: { taskTitle: 'A' },
      },
      {
        type: 'assigned',
        actorIds: ['karan'],
        projectId: 'p1',
        taskId: 't2',
        meta: { taskTitle: 'B' },
      },
      {
        type: 'assigned',
        actorIds: ['amit'],
        projectId: 'p2',
        taskId: 't3',
        meta: { taskTitle: 'C' },
      },
      {
        type: 'added_to_project',
        actorIds: ['amit'],
        projectId: 'p2',
        taskId: null,
        meta: { projectName: 'Home' },
      },
      { type: 'commented', actorIds: ['ravi'], projectId: 'p1', taskId: 't1', meta: {} },
      { type: 'assigned', actorIds: ['rajesh'], projectId: 'p1', taskId: 't9', meta: {} },
    ];
    const r = planJoinedEvents('rajesh', items);
    const karan = r.find((e) => e.recipientId === 'karan');
    const amit = r.find((e) => e.recipientId === 'amit');
    expect(r.map((e) => e.recipientId).sort()).toEqual(['amit', 'karan']);
    expect(karan).toMatchObject({
      type: 'person_joined',
      actorId: 'rajesh',
      taskId: 't1',
      meta: { taskTitle: 'A', taskCount: 2, projectCount: 0, personId: 'rajesh' },
    });
    expect(amit).toMatchObject({ projectId: 'p2', taskId: null, meta: { projectName: 'Home' } });
  });
});

describe('number change', () => {
  it('moves the assignee and their part done; History says "moved to the new number"', () => {
    const t = {
      assigneeIds: ['a', 'old'],
      creatorId: 'me',
      completion: { mode: 'all', doneBy: { old: 5 } },
    };
    const u = reassignTaskUpdate(t, 'old', 'new', 'me');
    expect(u?.assigneeIds).toEqual(['a', 'new']);
    expect(u?.responsibleIds).toEqual(['a', 'new']);
    expect(u?.lastModifiedBy).toBe('me');
    expect(u?.['completion.doneBy.new']).toBe(5);
    expect('completion.doneBy.old' in (u ?? {})).toBe(true);
    expect(reassignTaskUpdate({ assigneeIds: ['x'] }, 'old', 'new', 'me')).toBeNull();

    const before = { ...t, statusCategory: 'open', columnId: 'todo', serverNote: null };
    const after = {
      ...before,
      assigneeIds: ['a', 'new'],
      completion: { mode: 'all', doneBy: { new: 5 } },
      serverNote: { code: 'number_changed', at: 1, fromPersonId: 'old', toPersonId: 'new' },
    };
    const drafts = diffTask(before, after, { columns });
    expect(drafts.map((d) => d.type)).toEqual(['person_reassigned']);
    expect(drafts[0]).toMatchObject({
      old: 'old',
      new: 'new',
      meta: { fromPersonId: 'old', toPersonId: 'new' },
    });
  });
});

describe('attachments', () => {
  const doc = {
    name: 'photo.jpg',
    mime: 'image/jpeg',
    size: 10,
    storagePath: 'attachments/p/t/a/file',
    thumbPath: 'attachments/p/t/a/thumb',
    commentId: null,
    deletedAt: null,
  };
  it('History on create and soft delete only', () => {
    expect(diffAttachment('a', null, doc)).toEqual([
      {
        type: 'attachment_added',
        field: 'attachments',
        old: null,
        new: 'a',
        meta: {
          attachmentId: 'a',
          name: 'photo.jpg',
          mime: 'image/jpeg',
          size: 10,
          commentId: null,
        },
      },
    ]);
    expect(diffAttachment('a', doc, { ...doc, deletedAt: 1 })[0]?.type).toBe('attachment_removed');
    expect(diffAttachment('a', doc, { ...doc, width: 5 })).toEqual([]);
    expect(attachmentObjects(doc)).toEqual(['attachments/p/t/a/file', 'attachments/p/t/a/thumb']);
    expect(attachmentObjects({ ...doc, thumbPath: null })).toEqual(['attachments/p/t/a/file']);
  });
});
