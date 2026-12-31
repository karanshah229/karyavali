import type { Column, Tag } from '@karyavali/shared';

import { buildHistoryGroups, dayTitle } from './history-groups';
import {
  actorName,
  eventSentences,
  fill,
  historySentences,
  matchesFilter,
  toMillis,
  type HistoryEvent,
  type SentenceContext,
} from './history-sentences';
import { localChangesToEvents } from '../stores/local-changes';

const NOW = new Date(2026, 10, 29, 15, 0).getTime(); // Sun 29 Nov 2026, 15:00 local

const columns: Column[] = [
  { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
  { id: 'doing', name: 'Doing', category: 'in_progress', order: 'a1' },
  { id: 'done', name: 'Done', category: 'done', order: 'a2' },
];
const tags: Record<string, Tag> = {
  t1: { name: 'Urgent', color: 'red' },
  t2: { name: 'Home', color: 'blue' },
};

const ctx: SentenceContext = {
  viewerId: 'me',
  nameOf: (id) => ({ amit: 'Amit' })[id] ?? null,
  columns,
  tags,
  nowMs: NOW,
};

let n = 0;
function ev(partial: Partial<HistoryEvent>): HistoryEvent {
  n += 1;
  return {
    id: `e${n}`,
    atMs: NOW - 60_000,
    actorId: 'me',
    actorKind: 'user',
    type: 'field_changed',
    field: null,
    old: null,
    new: null,
    meta: null,
    ...partial,
  };
}

const texts = (e: HistoryEvent, c: SentenceContext = ctx) =>
  eventSentences(e, c).map((s) => s.text);
const ts = (d: Date) => ({ toMillis: () => d.getTime() });

describe('actorName', () => {
  it('says You for the viewer', () => {
    expect(actorName('me', 'user', ctx)).toBe('You');
  });
  it('uses the display name for others, Someone when unknown', () => {
    expect(actorName('amit', 'user', ctx)).toBe('Amit');
    expect(actorName('ghost', 'user', ctx)).toBe('Someone');
  });
  it('labels automation and system actors', () => {
    expect(actorName('rule1', 'automation', ctx)).toBe('Automation');
    expect(actorName(null, 'system', ctx)).toBe('Karyavali');
    expect(actorName(null, 'user', ctx)).toBe('Someone');
  });
});

describe('fill', () => {
  it('splits placeholders into parts and bolds the listed keys', () => {
    expect(fill('moved this from {old} to {new}', { old: 'A', new: 'B' }, ['new'])).toEqual([
      { text: 'moved this from ' },
      { text: 'A' },
      { text: ' to ' },
      { text: 'B', bold: true },
    ]);
  });
  it('leaves unknown placeholders as written', () => {
    expect(fill('x {y}', {})).toEqual([{ text: 'x ' }, { text: '{y}' }]);
  });
});

describe('toMillis', () => {
  it('reads Timestamps, seconds maps, numbers and dates', () => {
    expect(toMillis({ toMillis: () => 5 })).toBe(5);
    expect(toMillis({ seconds: 2, nanoseconds: 0 })).toBe(2000);
    expect(toMillis({ _seconds: 3 })).toBe(3000);
    expect(toMillis(7)).toBe(7);
    expect(toMillis(new Date(9))).toBe(9);
  });
  it('returns null for anything else', () => {
    expect(toMillis(null)).toBeNull();
    expect(toMillis('2026')).toBeNull();
    expect(toMillis(Number.NaN)).toBeNull();
    expect(
      toMillis({
        toMillis: () => {
          throw new Error('x');
        },
      }),
    ).toBeNull();
  });
});

describe('eventSentences (ux-spec §16.3)', () => {
  it('created', () => {
    expect(texts(ev({ type: 'task_created' }))).toEqual(['You created this task']);
  });

  it('puts the actor first, in bold', () => {
    const [s] = eventSentences(ev({ type: 'task_created', actorId: 'amit' }), ctx);
    expect(s?.parts[0]).toEqual({ text: 'Amit', bold: true });
    expect(s?.text).toBe('Amit created this task');
  });

  it('title', () => {
    expect(texts(ev({ field: 'title', old: 'Buy milk', new: 'Buy oat milk' }))).toEqual([
      'You renamed this from "Buy milk"',
    ]);
  });

  it('status, with both names bold', () => {
    const [s] = eventSentences(
      ev({ type: 'status_moved', field: 'columnId', old: 'todo', new: 'doing' }),
      ctx,
    );
    expect(s?.text).toBe('You moved this from To do to Doing');
    expect(s?.parts.filter((p) => p.bold).map((p) => p.text)).toEqual(['You', 'To do', 'Doing']);
  });

  it('status from nothing and to a deleted status', () => {
    expect(texts(ev({ type: 'status_moved', old: null, new: 'done' }))).toEqual([
      'You moved this to Done',
    ]);
    expect(texts(ev({ type: 'status_moved', old: 'gone', new: 'done' }))).toEqual([
      'You moved this from a deleted status to Done',
    ]);
  });

  it('due date: set, changed, removed', () => {
    const fri = ts(new Date(2026, 11, 4, 12));
    const sat = ts(new Date(2026, 11, 5, 12));
    expect(texts(ev({ field: 'dueAt', old: null, new: fri }))).toEqual([
      'You set the due date to Fri 4 Dec',
    ]);
    expect(texts(ev({ field: 'dueAt', old: fri, new: sat }))).toEqual([
      'You changed the due date from Fri 4 Dec to Sat 5 Dec',
    ]);
    expect(texts(ev({ field: 'dueAt', old: sat, new: null }))).toEqual([
      'You removed the due date',
    ]);
  });

  it('due date: same day with only a time change is skipped; year shown when not this year', () => {
    expect(
      texts(
        ev({
          field: 'dueAt',
          old: ts(new Date(2026, 11, 4, 9)),
          new: ts(new Date(2026, 11, 4, 17)),
        }),
      ),
    ).toEqual([]);
    expect(
      texts(ev({ field: 'dueAt', new: { seconds: new Date(2027, 0, 8, 12).getTime() / 1000 } })),
    ).toEqual(['You set the due date to Fri 8 Jan 2027']);
  });

  it('start date', () => {
    const d = ts(new Date(2026, 11, 1, 12));
    expect(texts(ev({ field: 'startAt', new: d }))).toEqual([
      'You set the start date to Tue 1 Dec',
    ]);
    expect(texts(ev({ field: 'startAt', old: d, new: ts(new Date(2026, 11, 2, 12)) }))).toEqual([
      'You changed the start date from Tue 1 Dec to Wed 2 Dec',
    ]);
    expect(texts(ev({ field: 'startAt', old: d }))).toEqual(['You removed the start date']);
  });

  it('hasTime flags alone add nothing', () => {
    expect(texts(ev({ field: 'dueHasTime', old: false, new: true }))).toEqual([]);
  });

  it('priority, with None for unset', () => {
    expect(texts(ev({ field: 'priority', old: 'low', new: 'high' }))).toEqual([
      'You changed priority from Low to High',
    ]);
    expect(texts(ev({ field: 'priority', old: null, new: 'urgent' }))).toEqual([
      'You changed priority from None to Urgent',
    ]);
    expect(texts(ev({ field: 'priority', old: 'medium', new: null }))).toEqual([
      'You changed priority from Medium to None',
    ]);
  });

  it('tags: one sentence per added and removed tag', () => {
    expect(texts(ev({ field: 'tagIds', old: ['t1'], new: ['t2', 'zz'] }))).toEqual([
      'You added the tag Home',
      'You added the tag a deleted tag',
      'You removed the tag Urgent',
    ]);
    const sentences = eventSentences(ev({ field: 'tagIds', old: [], new: ['t1', 't2'] }), ctx);
    expect(new Set(sentences.map((s) => s.key)).size).toBe(2);
  });

  it('description carries before/after for the tap detail', () => {
    const [s] = eventSentences(ev({ field: 'description', old: 'a', new: 'b' }), ctx);
    expect(s?.text).toBe('You edited the notes');
    expect(s?.detail).toEqual({ before: 'a', after: 'b' });
  });

  it('description detail tolerates non-strings', () => {
    const [s] = eventSentences(ev({ field: 'description', old: null, new: 'b' }), ctx);
    expect(s?.detail).toEqual({ before: '', after: 'b' });
  });

  it('subtask added (meta title, plain value, object value) and removed', () => {
    expect(texts(ev({ type: 'subtask_added', meta: { title: 'Call plumber' } }))).toEqual([
      'You added the subtask Call plumber',
    ]);
    expect(texts(ev({ type: 'subtask_added', new: 'Paint' }))).toEqual([
      'You added the subtask Paint',
    ]);
    expect(texts(ev({ type: 'subtask_added', new: { title: 'Sand' } }))).toEqual([
      'You added the subtask Sand',
    ]);
    expect(texts(ev({ type: 'subtask_removed', old: 'Paint' }))).toEqual([
      'You removed the subtask Paint',
    ]);
  });

  it('checklist: added, checked, unchecked, renamed, removed', () => {
    const before = [
      { id: 'a', text: 'Milk', done: false },
      { id: 'b', text: 'Eggs', done: true },
      { id: 'c', text: 'Bread', done: false },
      { id: 'd', text: 'Jam', done: false },
    ];
    const after = [
      { id: 'a', text: 'Milk', done: true },
      { id: 'b', text: 'Eggs', done: false },
      { id: 'c', text: 'Rye bread', done: false },
      { id: 'e', text: 'Tea', done: false },
    ];
    expect(texts(ev({ field: 'checklist', old: before, new: after }))).toEqual([
      'You checked "Milk"',
      'You unchecked "Eggs"',
      'You renamed "Bread" to "Rye bread" in the checklist',
      'You added "Tea" to the checklist',
      'You removed "Jam" from the checklist',
    ]);
  });

  it('checklist: reorder only says nothing; first item from null', () => {
    const items = [
      { id: 'a', text: 'A', done: false },
      { id: 'b', text: 'B', done: false },
    ];
    expect(texts(ev({ field: 'checklist', old: items, new: [...items].reverse() }))).toEqual([]);
    expect(texts(ev({ field: 'checklist', old: null, new: [items[0]] }))).toEqual([
      'You added "A" to the checklist',
    ]);
  });

  it('archive, delete, restore', () => {
    expect(texts(ev({ field: 'archived', old: false, new: true }))).toEqual([
      'You archived this task',
    ]);
    expect(texts(ev({ field: 'archived', old: true, new: false }))).toEqual([
      'You unarchived this task',
    ]);
    expect(texts(ev({ type: 'task_deleted' }))).toEqual(['You deleted this task']);
    expect(texts(ev({ type: 'task_restored', actorId: 'amit' }))).toEqual([
      'Amit restored this task',
    ]);
  });

  it('M2 events render without breaking M1', () => {
    expect(texts(ev({ type: 'assignee_added', new: 'amit' }))).toEqual(['You assigned Amit']);
    expect(texts(ev({ type: 'assignee_removed', old: 'me', actorId: 'amit' }))).toEqual([
      'Amit unassigned You',
    ]);
    expect(texts(ev({ type: 'comment_added' }))).toEqual(['You commented']);
    expect(
      eventSentences(ev({ type: 'comment_edited', old: 'x', new: 'y' }), ctx)[0]?.detail,
    ).toEqual({
      before: 'x',
      after: 'y',
    });
    // KD-29: the before / after of a comment shows no markdown syntax; mentions read as names.
    expect(
      eventSentences(
        ev({ type: 'comment_edited', old: '## Plan\n- ask @{amit}', new: '**Done** @{amit}' }),
        ctx,
      )[0]?.detail,
    ).toEqual({ before: 'Plan\nask @Amit', after: 'Done @Amit' });
    expect(texts(ev({ type: 'comment_deleted' }))).toEqual(['You deleted a comment']);
    expect(texts(ev({ type: 'shared_whatsapp' }))).toEqual(['You shared this on WhatsApp']);
  });

  it('M2 people sentences (§16.3)', () => {
    expect(texts(ev({ type: 'assignee_added', new: 'me', actorId: 'amit' }))).toEqual([
      'Amit assigned you',
    ]);
    expect(texts(ev({ type: 'assignee_added', new: 'me', actorId: 'me' }))).toEqual([
      'You assigned yourself',
    ]);
    expect(
      texts(ev({ type: 'assignee_removed', old: 'amit', actorId: 'amit', meta: { self: true } })),
    ).toEqual(['Amit unassigned themselves']);
    expect(
      texts(ev({ type: 'assignee_removed', old: 'amit', meta: { reason: 'member_removed' } })),
    ).toEqual(['You unassigned Amit (removed from the project)']);
    expect(
      texts(ev({ type: 'added_to_project', meta: { personId: 'amit', pending: true } })),
    ).toEqual(['You added Amit to the project (joins when they sign up)']);
    expect(
      texts(
        ev({
          type: 'person_joined',
          actorKind: 'system',
          actorId: null,
          meta: { personId: 'amit' },
        }),
      ),
    ).toEqual(['Amit joined Karyavali']);
    expect(texts(ev({ field: 'completion.mode', old: 'any', new: 'all' }))).toEqual([
      'You changed completion to Everyone completes',
    ]);
  });

  it('M2 completion sentences: parts in Everyone completes, forced and automatic completion', () => {
    expect(
      texts(
        ev({ type: 'completed_by', meta: { mode: 'all', taskComplete: false, done: 1, total: 3 } }),
      ),
    ).toEqual(['You marked their part done (1 of 3)']);
    expect(
      texts(
        ev({
          type: 'completion_undone',
          meta: { mode: 'all', taskComplete: false, done: 0, total: 3 },
        }),
      ),
    ).toEqual(['You marked their part not done (0 of 3)']);
    expect(texts(ev({ type: 'completed_by', meta: { mode: 'any' } }))).toEqual([]);
    expect(
      texts(
        ev({
          type: 'status_moved',
          old: 'todo',
          new: 'done',
          meta: { newName: 'Done', forced: true, doneCount: 1, total: 3 },
        }),
      ),
    ).toEqual(['You completed this for everyone (1 of 3 had marked their part)']);
    expect(
      texts(ev({ type: 'status_moved', new: 'done', meta: { reason: 'completed_by_all' } })),
    ).toEqual(['You completed this']);
    expect(
      texts(
        ev({
          type: 'status_moved',
          old: 'todo',
          new: 'done',
          meta: { newName: 'Done', newCategory: 'done', openBlockerIds: ['b1'] },
        }),
        { ...ctx, taskLabel: () => 'HOME-9' },
      ),
    ).toEqual(['You moved this to Done while it was blocked by HOME-9']);
  });

  it('M2 relation and comment sentences with tap targets', () => {
    const link = (type: string, relationType: string, extra = {}) =>
      ev({
        type,
        meta: {
          relationType,
          otherProjectId: 'home',
          otherTaskId: 'x9',
          otherShortId: 'HOME-9',
          otherTitle: 'Configure network',
          ...extra,
        },
      });
    const added = eventSentences(link('link_added', 'blocked_by'), ctx)[0];
    expect(added?.text).toBe('You marked this as blocked by HOME-9 Configure network');
    expect(added?.action).toEqual({ kind: 'task', projectId: 'home', taskId: 'x9' });
    expect(texts(link('link_removed', 'blocks'))).toEqual(['You removed blocking HOME-9']);
    expect(texts(link('link_added', 'relates_to'))).toEqual([
      'You marked this as related to HOME-9 Configure network',
    ]);
    expect(
      texts(link('link_added', 'blocked_by', { otherShortId: null, otherTitle: null })),
    ).toEqual(["You marked this as blocked by a task you can't see"]);

    const reply = eventSentences(
      ev({
        type: 'comment_added',
        actorId: 'amit',
        meta: { commentId: 'c1', parentAuthorId: 'me' },
      }),
      ctx,
    )[0];
    expect(reply?.text).toBe('Amit replied to You');
    expect(reply?.action).toEqual({ kind: 'comment', commentId: 'c1' });
    // A27 revised: the deleted text only for its author; mentions read as names.
    expect(
      eventSentences(ev({ type: 'comment_deleted', old: 'Hi @{amit}' }), ctx)[0]?.detail,
    ).toEqual({ before: 'Hi @Amit', after: '' });
    expect(
      eventSentences(ev({ type: 'comment_deleted', actorId: 'amit', old: 'secret' }), ctx)[0]
        ?.detail,
    ).toBeUndefined();
  });

  it('filters Comments and People (T8)', () => {
    expect(matchesFilter(ev({ type: 'comment_edited' }), 'comments')).toBe(true);
    expect(matchesFilter(ev({ type: 'assignee_added' }), 'people')).toBe(true);
    expect(matchesFilter(ev({ field: 'completion.mode' }), 'people')).toBe(true);
    expect(matchesFilter(ev({ type: 'status_moved' }), 'people')).toBe(false);
  });

  it('skips events with no M1 sentence', () => {
    expect(texts(ev({ type: 'completed_by', new: 'me' }))).toEqual([]);
    expect(texts(ev({ type: 'completion_undone' }))).toEqual([]);
    expect(texts(ev({ type: 'something_new' }))).toEqual([]);
    expect(texts(ev({ field: 'parentId', old: null, new: 'x' }))).toEqual([]);
    expect(texts(ev({ field: 'recurrence' }))).toEqual([]);
  });

  it('historySentences flattens in order', () => {
    const out = historySentences(
      [ev({ type: 'task_created' }), ev({ field: 'tagIds', old: [], new: ['t1', 't2'] })],
      ctx,
    );
    expect(out.map((s) => s.text)).toEqual([
      'You created this task',
      'You added the tag Urgent',
      'You added the tag Home',
    ]);
  });
});

describe('backend event shapes (packages/shared history.ts)', () => {
  it('status names come from meta, so renames do not rewrite History', () => {
    expect(
      texts(
        ev({
          type: 'status_moved',
          old: 'todo',
          new: 'x',
          meta: { oldName: 'Backlog', newName: 'Shipped' },
        }),
      ),
    ).toEqual(['You moved this from Backlog to Shipped']);
  });

  it('tag_added / tag_removed use meta name, then the project, then a fallback', () => {
    expect(
      texts(ev({ type: 'tag_added', new: 't1', meta: { tagId: 't1', name: 'Errands' } })),
    ).toEqual(['You added the tag Errands']);
    expect(
      texts(ev({ type: 'tag_removed', old: 't2', meta: { tagId: 't2', name: null } })),
    ).toEqual(['You removed the tag Home']);
    expect(texts(ev({ type: 'tag_added', new: 'gone', meta: null }))).toEqual([
      'You added the tag a deleted tag',
    ]);
  });

  it('checklist_item_* events', () => {
    const m = { itemId: 'i', text: 'Milk' };
    expect(texts(ev({ type: 'checklist_item_added', new: 'Milk', meta: m }))).toEqual([
      'You added "Milk" to the checklist',
    ]);
    expect(texts(ev({ type: 'checklist_item_checked', meta: m }))).toEqual(['You checked "Milk"']);
    expect(texts(ev({ type: 'checklist_item_unchecked', meta: m }))).toEqual([
      'You unchecked "Milk"',
    ]);
    expect(texts(ev({ type: 'checklist_item_removed', old: 'Milk', meta: m }))).toEqual([
      'You removed "Milk" from the checklist',
    ]);
    expect(
      texts(
        ev({
          type: 'checklist_item_edited',
          old: 'Milk',
          new: 'Oat milk',
          meta: { itemId: 'i', text: 'Oat milk' },
        }),
      ),
    ).toEqual(['You renamed "Milk" to "Oat milk" in the checklist']);
    expect(texts(ev({ type: 'checklist_item_checked', new: 'Tea', meta: null }))).toEqual([
      'You checked "Tea"',
    ]);
  });

  it('subtask events by reason, with the child id never shown', () => {
    const base = { taskId: 'c1', title: 'Paint' };
    expect(
      texts(ev({ type: 'subtask_added', new: 'c1', meta: { ...base, reason: 'created' } })),
    ).toEqual(['You added the subtask Paint']);
    expect(
      texts(ev({ type: 'subtask_added', new: 'c1', meta: { ...base, reason: 'restored' } })),
    ).toEqual(['You restored the subtask Paint']);
    expect(
      texts(ev({ type: 'subtask_removed', old: 'c1', meta: { ...base, reason: 'deleted' } })),
    ).toEqual(['You deleted the subtask Paint']);
    expect(
      texts(ev({ type: 'subtask_removed', old: 'c1', meta: { ...base, reason: 'reparented' } })),
    ).toEqual(['You removed the subtask Paint']);
    expect(
      texts(
        ev({
          type: 'subtask_added',
          new: 'c1',
          meta: { taskId: 'c1', title: null, reason: 'created' },
        }),
      ),
    ).toEqual(['You added the subtask a subtask']);
  });

  it('task_archived / task_unarchived', () => {
    expect(texts(ev({ type: 'task_archived', field: 'archived' }))).toEqual([
      'You archived this task',
    ]);
    expect(texts(ev({ type: 'task_unarchived', field: 'archived' }))).toEqual([
      'You unarchived this task',
    ]);
  });

  it('due date with time uses meta.newHasTime', () => {
    const at = new Date(2026, 11, 4, 17, 30);
    const [s] = texts(
      ev({ field: 'dueAt', old: null, new: ts(at), meta: { oldHasTime: false, newHasTime: true } }),
    );
    expect(s).toMatch(/^You set the due date to Fri 4 Dec \S+/);
    expect(s).not.toBe('You set the due date to Fri 4 Dec');
    // Same day, time added: the line shows because the visible text changed.
    expect(
      texts(
        ev({
          field: 'dueAt',
          old: ts(new Date(2026, 11, 4, 12)),
          new: ts(at),
          meta: { oldHasTime: false, newHasTime: true },
        }),
      ),
    ).toHaveLength(1);
  });
});

describe('matchesFilter (T8)', () => {
  it('filters status and field changes', () => {
    const status = ev({ type: 'status_moved' });
    const field = ev({ field: 'title' });
    const created = ev({ type: 'task_created' });
    expect([status, field, created].filter((e) => matchesFilter(e, 'all'))).toHaveLength(3);
    expect([status, field, created].filter((e) => matchesFilter(e, 'status'))).toEqual([status]);
    expect([status, field, created].filter((e) => matchesFilter(e, 'fields'))).toEqual([field]);
  });
});

describe('buildHistoryGroups', () => {
  const s = (e: Partial<HistoryEvent>) => eventSentences(ev({ type: 'task_created', ...e }), ctx);

  it('sorts newest first and hides repeated avatars within 2 minutes', () => {
    const a = s({ atMs: NOW - 10 * 60_000 });
    const b = s({ atMs: NOW - 9 * 60_000 });
    const c = s({ atMs: NOW - 60_000, actorId: 'amit' });
    const d = s({ atMs: NOW - 30 * 60_000 });
    const [group] = buildHistoryGroups([...a, ...b, ...c, ...d], [], NOW, false);
    expect(group?.title).toBeNull();
    expect(group?.rows.map((r) => [r.actorId, r.showAvatar])).toEqual([
      ['amit', true],
      ['me', true],
      ['me', false],
      ['me', true],
    ]);
    expect(group?.rows[0]?.relative).toBe('1 min ago');
    expect(group?.rows[0]?.absolute).toMatch(/^Sun 29 Nov /);
  });

  it('puts pending changes first, under "Waiting to sync", with no time', () => {
    const local = historySentences(
      localChangesToEvents(
        [
          {
            id: 'l1',
            type: 'field_changed',
            field: 'priority',
            old: null,
            new: 'high',
            meta: null,
          },
          {
            id: 'l2',
            type: 'status_moved',
            field: 'columnId',
            old: 'todo',
            new: 'doing',
            meta: null,
          },
        ],
        'me',
      ),
      ctx,
    );
    const groups = buildHistoryGroups(s({}), local, NOW, false);
    expect(groups.map((g) => g.title)).toEqual(['Waiting to sync', null]);
    const pending = groups[0]!;
    expect(pending.pending).toBe(true);
    // Newest local change first.
    expect(pending.rows.map((r) => r.text)).toEqual([
      'You moved this from To do to Doing',
      'You changed priority from None to High',
    ]);
    expect(pending.rows.every((r) => r.relative === null && r.absolute === null)).toBe(true);
    expect(pending.rows.map((r) => r.showAvatar)).toEqual([true, false]);
  });

  it('groups by day for the full history', () => {
    const today = s({ atMs: NOW - 60_000 });
    const yesterday = s({ atMs: new Date(2026, 10, 28, 10).getTime() });
    const older = s({ atMs: new Date(2026, 11 - 9, 3, 10).getTime() });
    const groups = buildHistoryGroups([...older, ...today, ...yesterday], [], NOW, true);
    expect(groups.map((g) => g.title)).toEqual(['Today', 'Yesterday', '3 Mar']);
  });

  it('returns nothing for no entries', () => {
    expect(buildHistoryGroups([], [], NOW, true)).toEqual([]);
    expect(buildHistoryGroups([], [], NOW, false)).toEqual([]);
  });

  it('dayTitle shows the year for other years', () => {
    expect(dayTitle(new Date(2025, 11, 3).getTime(), NOW)).toBe('3 Dec 2025');
  });
});

describe('M3 sentences (16.3)', () => {
  const text = (p: Partial<HistoryEvent>) => eventSentences(ev(p), ctx)[0]?.text;

  it('Linked tasks', () => {
    expect(text({ type: 'mirror_added', meta: { side: 'original' } })).toBe(
      'You added this to another project',
    );
    expect(
      text({
        type: 'mirror_added',
        actorId: 'amit',
        meta: {
          side: 'linked',
          sourceProjectName: 'Work',
          sourceProjectId: 'w',
          sourceTaskId: 't',
        },
      }),
    ).toBe('Amit added this from Work');
    expect(
      text({
        type: 'mirror_removed',
        actorId: null,
        actorKind: 'system',
        meta: { side: 'original' },
      }),
    ).toBe('This was removed from another project');
    expect(
      text({
        type: 'mirror_synced',
        actorId: null,
        actorKind: 'system',
        meta: { statusLabel: 'Review', toName: 'Doing' },
      }),
    ).toBe('The original moved to Review, so this moved to Doing');
    expect(
      text({
        type: 'mirror_frozen',
        actorId: null,
        meta: { reason: 'no_access', personId: 'amit' },
      }),
    ).toBe('This stopped updating: Amit can no longer see the original');
    expect(text({ type: 'mirror_resumed', actorId: null })).toBe('This is updating again');
  });

  it('move, copy, clones', () => {
    expect(
      text({
        type: 'moved_project',
        meta: {
          fromProjectName: 'Work',
          fromShortId: 'WORK-4',
          toProjectName: 'Home setup',
          droppedTagNames: ['Urgent'],
        },
      }),
    ).toBe('You moved this from Work (WORK-4) to Home setup and removed the tags Urgent');
    expect(
      text({ type: 'copied_from', meta: { otherShortId: 'HOME-3', otherTitle: 'Buy router' } }),
    ).toBe('You created this as a copy of HOME-3 Buy router');
    expect(text({ type: 'copy_made', meta: {} })).toBe(
      "You made a copy in a project you can't see",
    );
    expect(
      text({ type: 'link_removed', meta: { relationType: 'clones', otherShortId: 'HOME-3' } }),
    ).toBe('You removed clones HOME-3');
  });

  it('time spent and repeats', () => {
    expect(text({ type: 'time_logged', meta: { minutes: 150, workDate: '2026-11-29' } })).toBe(
      'You logged 2h 30m',
    );
    expect(text({ type: 'time_logged', meta: { minutes: 30, workDate: '2026-11-27' } })).toMatch(
      /^You logged 30m for /,
    );
    expect(text({ type: 'time_edited', meta: { oldMinutes: 30, newMinutes: 60 } })).toBe(
      'You changed a time entry from 30m to 1h',
    );
    expect(text({ type: 'recurrence_set', meta: { summary: 'every day' } })).toBe(
      'You set this to repeat every day',
    );
    const spawned = (meta: object) =>
      text({ type: 'recurrence_spawned', actorId: null, meta: { nextTaskId: 'n', ...meta } });
    expect(spawned({ dueDate: '2026-12-08' })).toMatch(/^Next one created: .*, due .*8/);
    // KD-86: a repeating task has no due date.
    expect(spawned({ dueDate: null, dueAtMs: null })).toMatch(/^Next one created: (?!.*due)/);
    expect(text({ type: 'recurrence_spawned', actorId: null, meta: { last: true } })).toBe(
      'This was the last one',
    );
    expect(
      text({ type: 'created_from_recurrence', actorId: null, meta: { previousShortId: 'HOME-2' } }),
    ).toBe('Created as the next one after HOME-2');
    expect(matchesFilter(ev({ type: 'time_logged' }), 'fields')).toBe(true);
    expect(matchesFilter(ev({ type: 'moved_project' }), 'fields')).toBe(false);
  });
});

describe('approval (KD-94)', () => {
  it.each([
    [{ type: 'completed_by', meta: { waitingFor: 'amit' } }, 'You finished this. Waiting for Amit'],
    [{ type: 'status_moved', meta: { approved: true } }, 'You approved this'],
    [{ type: 'sent_back' }, 'You sent this back'],
    [{ type: 'sent_back', new: 'The sink is full.' }, 'The sink is full.'],
    [{ type: 'approver_changed', new: 'amit' }, 'Amit'],
    [{ type: 'approver_changed', new: 'none' }, 'approver'],
    [{ type: 'approver_changed', new: null }, 'removed the approver'],
  ])('%j', (event, part) => {
    const [text] = texts(ev(event as Partial<HistoryEvent>));
    expect(text).toMatch(/^You /);
    expect(text).toContain(part);
    expect(text).not.toMatch(/[{}]/);
  });
});

describe('Needs a photo (KD-91)', () => {
  it.each([
    [
      { type: 'field_changed', field: 'needsPhoto', old: false, new: true },
      'turned on Needs a photo',
    ],
    [
      { type: 'field_changed', field: 'needsPhoto', old: true, new: false },
      'turned off Needs a photo',
    ],
    [{ type: 'status_moved', meta: { noPhoto: true } }, 'completed this without a photo'],
  ])('%j', (event, part) => {
    const [text] = texts(ev(event as Partial<HistoryEvent>));
    expect(text).toContain(part);
  });
});
