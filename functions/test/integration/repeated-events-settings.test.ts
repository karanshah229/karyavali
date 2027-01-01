/**
 * KD-48, like repeated-events.test.ts, for comments, people, project settings and time entries:
 * the same event twice, late, or after a step that failed.
 */
import './no-triggers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDatabase } from 'firebase-admin/database';
import { defaultColumns, presenceKey, presencePaths } from '@karyavali/shared';
import { onPrefsWrite, onTimeLogWrite } from '../../src/handlers/m3';
import { onMemberWrite } from '../../src/handlers/members';
import { onProjectWrite } from '../../src/handlers/projects';
import { onCommentWrite } from '../../src/handlers/tasks';
import { cleanup, db } from './helpers';
import { ANN, BOB, change, run, taskDoc, ts, type Doc, type Event } from './repeated-helpers';

const CAT = 'cat';
const PEOPLE = [ANN, BOB, CAT];
let n = 0;
let P = '';
const task = (id: string) => db.doc(`projects/${P}/tasks/${id}`);
const project = () => db.doc(`projects/${P}`);
const audit = async (path: string) =>
  (await db.collection(`${path}/audit`).get()).docs.map((d) => d.data() as { type: string });
const types = async (path: string) => (await audit(path)).map((d) => d.type).sort();
const inbox = async (pid: string) => (await db.collection(`people/${pid}/inbox`).get()).docs;
const pushes = async () => (await db.collection('_pushLog').get()).size;
const readAll = async (pid: string) => {
  for (const r of await inbox(pid)) await r.ref.update({ readAt: ts() });
};
const gone = async () => {
  await db.recursiveDelete(project());
};

const comment = (id: string, write: Doc | null) =>
  change(`projects/${P}/tasks/t/comments/${id}`, write);
const deliverComment = (e: Event) =>
  run(onCommentWrite, e, { projectId: P, taskId: 't', commentId: e.path.split('/')[5] });
const member = (pid: string, write: Doc | null) => change(`projects/${P}/members/${pid}`, write);
const deliverMember = (e: Event) =>
  run(onMemberWrite, e, { projectId: P, personId: e.path.split('/')[3] });
const settings = (write: Doc) => change(`projects/${P}`, { lastModifiedBy: ANN, ...write });
const deliverSettings = (e: Event) => run(onProjectWrite, e, { projectId: P });
const log = (id: string, write: Doc | null) =>
  change(`projects/${P}/tasks/t/timeLogs/${id}`, write);
const deliverLog = (e: Event) =>
  run(onTimeLogWrite, e, { projectId: P, taskId: 't', logId: e.path.split('/')[5] });

const commentDoc = (o: Doc = {}): Doc => ({
  authorId: ANN,
  body: 'Which colour?',
  mentionIds: [],
  parentCommentId: null,
  createdAt: ts(),
  updatedAt: ts(),
  editedAt: null,
  deletedAt: null,
  lastModifiedBy: ANN,
  ...o,
});
const memberDoc = (o: Doc = {}): Doc => ({
  role: 'member',
  state: 'active',
  via: 'invite',
  addedBy: ANN,
  createdAt: ts(),
  updatedAt: ts(),
  lastModifiedBy: ANN,
  ...o,
});
const logDoc = (o: Doc = {}): Doc => ({
  personId: ANN,
  minutes: 10,
  workDate: '2026-12-25',
  createdAt: ts(),
  updatedAt: ts(),
  deletedAt: null,
  lastModifiedBy: ANN,
  ...o,
});
const field = (o: Doc = {}): Doc => ({
  name: 'Cost',
  type: 'text',
  options: [],
  order: 'a0',
  createdAt: ts(),
  deletedAt: null,
  ...o,
});
const rule = (action: Doc): Doc => ({
  name: 'A rule',
  state: 'on',
  pausedReason: null,
  trigger: { type: 'task_created' },
  conditions: [],
  actions: [action],
});

/** Every write to this person's Inbox fails, until the returned function is called. */
function inboxDown(): () => void {
  const real = db.runTransaction.bind(db);
  const spy = vi.spyOn(db, 'runTransaction').mockImplementation(((fn: (tx: object) => unknown) =>
    real((tx) => {
      const create = tx.create.bind(tx);
      tx.create = (ref: { path: string }, data: never) => {
        if (ref.path.includes('/inbox/')) throw new Error('unavailable');
        return create(ref as never, data);
      };
      return fn(tx) as Promise<unknown>;
    })) as never);
  return () => {
    spy.mockRestore();
  };
}

beforeAll(async () => {
  // Pushes are then written to _pushLog.
  vi.stubEnv('FUNCTIONS_EMULATOR', 'true');
  for (const pid of PEOPLE) {
    await db.doc(`people/${pid}`).set({ state: 'active' });
    await db.doc(`people/${pid}/devices/d`).set({ token: `token-${pid}` });
    await db.doc(`peoplePublic/${pid}`).set({ state: 'active', displayName: pid });
  }
});
beforeEach(async () => {
  P = `s${++n}`;
  for (const pid of PEOPLE) await db.recursiveDelete(db.collection(`people/${pid}/inbox`));
  await db.recursiveDelete(db.collection('_pushLog'));
  await project().set({
    name: 'Flat',
    key: 'FLT',
    nextNumber: 1,
    ownerId: ANN,
    memberIds: [ANN, BOB],
    columns: defaultColumns(),
    tags: { red: { name: 'Red', color: 'red' } },
    defaultCompletionMode: 'any',
    archived: false,
    updatedAt: ts(),
    lastModifiedBy: ANN,
  });
  await db.doc(`projects/${P}/members/${ANN}`).set(memberDoc({ role: 'owner', via: 'creator' }));
  await db.doc(`projects/${P}/members/${BOB}`).set(memberDoc());
  await task('t').set(taskDoc({ assigneeIds: [BOB], responsibleIds: [BOB] }));
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(cleanup);

describe('comments', () => {
  it('twice: one History entry, one Inbox row and one push, also after the row was read', async () => {
    const e = await comment('c', commentDoc());
    await deliverComment(e);
    await deliverComment(e);
    await readAll(BOB);
    await deliverComment(e);
    expect(await types(`projects/${P}/tasks/t`)).toEqual(['comment_added']);
    expect(await inbox(BOB)).toHaveLength(1);
    expect(await pushes()).toBe(1);
  });

  it('a notification that fails is sent by the repeated event', async () => {
    const e = await comment('c', commentDoc());
    const up = inboxDown();
    await expect(deliverComment(e)).rejects.toThrow('unavailable');
    up();
    await deliverComment(e);
    expect(await inbox(BOB)).toHaveLength(1);
    expect(await types(`projects/${P}/tasks/t`)).toEqual(['comment_added']);
  });

  it('late: a comment deleted since is not sent to anyone', async () => {
    const e = await comment('c', commentDoc());
    await deliverComment(await comment('c', { deletedAt: ts(), body: '' }));
    await deliverComment(e);
    expect(await inbox(BOB)).toHaveLength(0);
    expect(await types(`projects/${P}/tasks/t`)).toEqual(['comment_added', 'comment_deleted']);
  });

  it('late: shows the text as it is now, and only to people still mentioned', async () => {
    await db.doc(`projects/${P}/members/${CAT}`).set(memberDoc());
    await project().update({ memberIds: [ANN, BOB, CAT] });
    const e = await comment('c', commentDoc({ mentionIds: [CAT], body: 'My PIN is 1' }));
    await comment('c', { mentionIds: [], body: 'Never mind', editedAt: ts() });
    await deliverComment(e);
    expect(await inbox(CAT)).toHaveLength(0);
    expect((await inbox(BOB))[0]?.get('excerpt')).toBe('Never mind');
  });

  it('after the project is gone: leaves nothing behind', async () => {
    const e = await comment('c', commentDoc());
    const del = await comment('c', { deletedAt: ts(), body: '' });
    await gone();
    await deliverComment(e);
    await deliverComment(del);
    expect(await types(`projects/${P}/tasks/t`)).toEqual([]);
    const kept = await db.collection(`people/${ANN}/deletedComments`).get();
    expect(kept.docs.filter((d) => d.get('projectId') === P)).toHaveLength(0);
  });

  it('the text of a deleted comment is not kept for a person who is gone', async () => {
    await comment('c', commentDoc({ authorId: 'zoe' }));
    await deliverComment(await comment('c', { deletedAt: ts(), body: '' }));
    expect((await db.collection('people/zoe/deletedComments').get()).size).toBe(0);
  });

  it('an event older than an hour is left alone', async () => {
    const e = await comment('c', commentDoc());
    await deliverComment({ ...e, time: new Date(Date.now() - 61 * 60_000).toISOString() });
    expect(await types(`projects/${P}/tasks/t`)).toEqual([]);
  });
});

describe('people of a project', () => {
  it('added, twice: one History entry, one Inbox row and one push', async () => {
    const e = await member(CAT, memberDoc());
    await deliverMember(e);
    await readAll(CAT);
    await deliverMember(e);
    expect((await project().get()).get('memberIds')).toEqual([ANN, BOB, CAT].sort());
    expect(await types(`projects/${P}`)).toEqual(['member_added']);
    expect(await inbox(CAT)).toHaveLength(1);
    expect(await pushes()).toBe(1);
  });

  it('a notification that fails is sent by the repeated event', async () => {
    const e = await member(CAT, memberDoc());
    const up = inboxDown();
    await expect(deliverMember(e)).rejects.toThrow('unavailable');
    up();
    await deliverMember(e);
    expect(await inbox(CAT)).toHaveLength(1);
  });

  it('late: added, then removed; ends without telling them, and they stay out', async () => {
    const e = await member(CAT, memberDoc({ state: 'pending' }));
    await deliverMember(await member(CAT, null));
    await deliverMember(e);
    expect(await inbox(CAT)).toHaveLength(0);
    expect((await project().get()).get('memberIds')).toEqual([ANN, BOB]);
    expect((await db.doc(`projects/${P}/members/${CAT}`).get()).exists).toBe(false);
  });

  it('late: a role changed again since is told once, as it is now', async () => {
    const viewer = await member(BOB, { role: 'viewer', lastModifiedBy: ANN });
    const back = await member(BOB, { role: 'member', lastModifiedBy: ANN });
    await deliverMember(back);
    await deliverMember(viewer);
    const rows = await inbox(BOB);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.get('meta.role')).toBe('member');
  });

  it('late: a rule naming someone who was removed and is back stays on', async () => {
    const r = db.doc(`projects/${P}/rules/r`);
    await r.set(rule({ kind: 'assign', value: BOB }));
    const left = await member(BOB, null);
    await member(BOB, memberDoc());
    await deliverMember(left);
    expect((await r.get()).get('state')).toBe('on');
  });

  it('a rule paused because someone left: the owner is told by the repeated event', async () => {
    const r = db.doc(`projects/${P}/rules/r`);
    await r.set(rule({ kind: 'assign', value: BOB }));
    const left = await member(BOB, null);
    const up = inboxDown();
    await expect(deliverMember(left)).rejects.toThrow('unavailable');
    up();
    await deliverMember(left);
    await deliverMember(left);
    expect((await r.get()).get('state')).toBe('paused');
    expect((await inbox(ANN)).map((d) => d.get('type') as string)).toEqual(['rule_paused']);
    expect((await types(`projects/${P}`)).filter((t) => t === 'rule_paused')).toHaveLength(1);
  });

  it('after the project is gone: leaves nothing behind', async () => {
    const e = await member(CAT, memberDoc());
    await gone();
    await deliverMember(e);
    expect(await types(`projects/${P}`)).toEqual([]);
    expect(await inbox(CAT)).toHaveLength(0);
  });
});

describe('project settings', () => {
  const presence = async () => {
    const list = await getDatabase()
      .ref(presencePaths.access(presenceKey(P, 't')))
      .get();
    return Object.keys((list.val() ?? {}) as Doc).sort();
  };

  it('late: someone removed since does not get back into the presence lists', async () => {
    const added = await settings({ memberIds: [ANN, BOB, CAT] });
    await deliverSettings(await settings({ memberIds: [ANN, BOB] }));
    await deliverSettings(added);
    expect(await presence()).toEqual([ANN, BOB]);
  });

  it('presence lists that fail are written by the repeated event', async () => {
    const added = await settings({ memberIds: [ANN, BOB, CAT] });
    const root = Object.getPrototypeOf(getDatabase().ref()) as { update: () => Promise<void> };
    const spy = vi.spyOn(root, 'update').mockRejectedValueOnce(new Error('unavailable'));
    await expect(deliverSettings(added)).rejects.toThrow('unavailable');
    spy.mockRestore();
    await deliverSettings(added);
    expect(await presence()).toEqual([ANN, BOB, CAT].sort());
  });

  const without = (id: string) => defaultColumns().filter((c) => c.id !== id);

  it('a deleted Status, twice: tasks move once, and one moved since stays', async () => {
    await task('a').set(taskDoc({ columnId: 'doing', statusCategory: 'in_progress' }));
    const e = await settings({ columns: without('doing'), columnMoves: { doing: 'todo' } });
    await deliverSettings(e);
    expect((await task('a').get()).get('columnId')).toBe('todo');
    await task('a').update({ columnId: 'done', statusCategory: 'done' });
    await deliverSettings(e);
    expect((await task('a').get()).get('columnId')).toBe('done');
    expect((await project().get()).get('columnMoves')).toBeUndefined();
  });

  it('late: a Status that is back keeps its tasks', async () => {
    await task('a').set(taskDoc({ columnId: 'doing', statusCategory: 'in_progress' }));
    const e = await settings({ columns: without('doing') });
    await settings({ columns: defaultColumns() });
    await deliverSettings(e);
    expect((await task('a').get()).get('columnId')).toBe('doing');
    expect((await project().get()).get('deletedColumns.doing')).toBeUndefined();
  });

  it('late: tasks do not go to a Status that was deleted since', async () => {
    const extra = [
      ...defaultColumns(),
      { id: 'wait', name: 'Waiting', category: 'open', order: 'z1' },
      { id: 'next', name: 'Next', category: 'open', order: 'z2' },
    ];
    await settings({ columns: extra });
    await task('a').set(taskDoc({ columnId: 'wait' }));
    const first = await settings({
      columns: extra.filter((c) => c.id !== 'wait'),
      columnMoves: { wait: 'next' },
    });
    await deliverSettings(
      await settings({ columns: defaultColumns(), columnMoves: { next: 'doing' } }),
    );
    await deliverSettings(first);
    expect((await task('a').get()).get('columnId')).toBe('doing');
  });

  it('late: a Status that changed type again since: its tasks have the type it has now', async () => {
    const typed = (category: string) =>
      defaultColumns().map((c) => (c.id === 'doing' ? { ...c, category } : c));
    await task('a').set(taskDoc({ columnId: 'doing', statusCategory: 'in_progress' }));
    const done = await settings({ columns: typed('done') });
    await deliverSettings(await settings({ columns: typed('open') }));
    await deliverSettings(done);
    expect((await task('a').get()).get('statusCategory')).toBe('open');
  });

  it('late: a tag that is back stays on its tasks', async () => {
    await task('a').set(taskDoc({ tagIds: ['red'] }));
    const e = await settings({ tags: {} });
    await settings({ tags: { red: { name: 'Red', color: 'red' } } });
    await deliverSettings(e);
    expect((await task('a').get()).get('tagIds')).toEqual(['red']);
  });

  it('a deleted field, twice: cleared with one History entry per task', async () => {
    await settings({ fieldDefs: { cost: field() } });
    await task('a').set(taskDoc({ fields: { cost: '12' } }));
    const e = await settings({ fieldDefs: { cost: field({ deletedAt: ts() }) } });
    await deliverSettings(e);
    await deliverSettings(e);
    expect((await task('a').get()).get('fields.cost')).toBeUndefined();
    expect(await types(`projects/${P}/tasks/a`)).toEqual(['field_deleted']);
    expect(await types(`projects/${P}`)).toEqual(['field_deleted']);
  });

  it('late: values of a field that is back stay', async () => {
    await settings({ fieldDefs: { cost: field() } });
    await task('a').set(taskDoc({ fields: { cost: '12' } }));
    const e = await settings({ fieldDefs: { cost: field({ deletedAt: ts() }) } });
    await settings({ fieldDefs: { cost: field() } });
    await deliverSettings(e);
    expect((await task('a').get()).get('fields.cost')).toBe('12');
  });

  it('a changed field type goes back once, and not back and forth', async () => {
    await settings({ fieldDefs: { cost: field() } });
    // An altered app need not set updatedAt; the rules do make it sign the write.
    const before = await project().get();
    await project().update({ 'fieldDefs.cost.type': 'number', lastModifiedBy: ANN });
    const changed = await project().get();
    const path = project().path;
    await deliverSettings({ id: `type${n}`, path, before, after: changed });
    const back = await project().get();
    expect(back.get('fieldDefs.cost.type')).toBe('text');
    // Going back is a write too, with its own event.
    await deliverSettings({ id: `back${n}`, path, before: changed, after: back });
    expect((await project().get()).get('fieldDefs.cost.type')).toBe('text');
  });

  it('a rule that uses a deleted tag: a failed notification comes with the repeated event', async () => {
    const r = db.doc(`projects/${P}/rules/r`);
    await r.set(rule({ kind: 'add_tag', value: 'red' }));
    await task('a').set(taskDoc({ tagIds: ['red'] }));
    const e = await settings({ tags: {} });
    const up = inboxDown();
    await expect(deliverSettings(e)).rejects.toThrow('unavailable');
    up();
    // The other steps are done all the same.
    expect((await task('a').get()).get('tagIds')).toEqual([]);
    await deliverSettings(e);
    expect((await r.get()).get('state')).toBe('paused');
    expect(await inbox(ANN)).toHaveLength(1);
  });

  it('a Linked task that stops: a failed notification comes with the repeated event', async () => {
    const holder = `${P}h`;
    await db.doc(`projects/${holder}`).set({
      name: 'Work',
      ownerId: CAT,
      memberIds: [CAT],
      columns: defaultColumns(),
      tags: {},
    });
    const mirror = db.doc(`projects/${holder}/tasks/m`);
    await project().update({ memberIds: [ANN, BOB, CAT] });
    await mirror.set(
      taskDoc({
        kind: 'mirror',
        creatorId: CAT,
        linkState: 'live',
        source: { projectId: P, taskId: 't' },
        snapshot: { title: 'Paint wall' },
      }),
    );
    const left = await settings({ memberIds: [ANN, BOB] });
    const up = inboxDown();
    await expect(deliverSettings(left)).rejects.toThrow('unavailable');
    up();
    await deliverSettings(left);
    await deliverSettings(left);
    expect((await mirror.get()).get('linkState')).toBe('frozen');
    expect((await inbox(CAT)).map((d) => d.get('type') as string)).toEqual(['mirror_frozen']);
  });

  it('after the project is gone: leaves nothing behind', async () => {
    const e = await settings({ defaultCompletionMode: 'all', columns: without('doing') });
    await gone();
    await deliverSettings(e);
    expect(await types(`projects/${P}`)).toEqual([]);
    expect((await project().get()).exists).toBe(false);
  });
});

describe('time entries', () => {
  it('40 at once: the total is right, and each is in History once', async () => {
    const events = await Promise.all(
      Array.from({ length: 40 }, (_, i) => log(`l${i}`, logDoc({ minutes: i + 1 }))),
    );
    // Like Cloud Functions: an event that lost the wait for the task's lock comes again.
    const settle = async (e: Event, again = 5): Promise<unknown> =>
      deliverLog(e).catch((err: unknown) => {
        if ((err as { code?: unknown }).code !== 10 || again === 0) throw err;
        return settle(e, again - 1);
      });
    await Promise.all([...events, ...events.slice(0, 10)].map((e) => settle(e)));
    expect((await task('t').get()).get('timeLoggedMinutes')).toBe(820);
    expect(await types(`projects/${P}/tasks/t`)).toHaveLength(40);
  });

  it('of two runs at once, the older count is not the one that stays', async () => {
    const first = await log('a', logDoc({ minutes: 10 }));
    const real = db.runTransaction.bind(db);
    let second: Promise<unknown> | null = null;
    // Another entry is saved and counted between this run's count and its write.
    vi.spyOn(db, 'runTransaction').mockImplementation((async (fn: never) => {
      if (!second) {
        second = (async () => deliverLog(await log('b', logDoc({ minutes: 5 }))))();
        await second;
      }
      return real(fn);
    }) as never);
    await deliverLog(first);
    expect((await task('t').get()).get('timeLoggedMinutes')).toBe(15);
  });

  it('after the task or the project is gone: leaves nothing behind', async () => {
    const e = await log('a', logDoc());
    await task('t').delete();
    await deliverLog(e);
    expect(await types(`projects/${P}/tasks/t`)).toEqual([]);
    await gone();
    await deliverLog(e);
    expect(await types(`projects/${P}/tasks/t`)).toEqual([]);
  });
});

describe('the approver of an account who deletes theirs (KD-94)', () => {
  const PREFS = `people/${ANN}/prefs/main`;
  const told = async () =>
    (await inbox(ANN)).filter((d) => d.get('type') === 'approver_changed').length;
  const leaves = () => settings({ memberIds: [ANN], lastModifiedBy: null });
  const deliverPrefs = (e: Event) => run(onPrefsWrite, e, { personId: ANN, docId: 'main' });

  beforeEach(async () => {
    await db.doc(PREFS).set({ approver: BOB, updatedAt: ts() });
    await project().update({ ownerApprover: BOB, cannotApprove: [] });
  });
  afterEach(async () => {
    await db.doc(PREFS).delete();
    await gone();
  });
  /** As `replaceDeletedApprover` does it: not signed by the person. */
  const replaced = async (): Promise<Event> => {
    const ref = db.doc(PREFS);
    const before = await ref.get();
    await ref.update({ approver: ANN });
    return { id: `prefs-${P}`, path: PREFS, before, after: await ref.get() };
  };

  it('the Owner is told once when the project hears first that the person left', async () => {
    const account = await replaced();
    await deliverSettings(await leaves());
    expect(await told()).toBe(0);
    await deliverPrefs(account);
    expect(await told()).toBe(1);
  });

  it('and once when the account was copied first', async () => {
    const account = await replaced();
    const left = await leaves();
    await deliverPrefs(account);
    await deliverSettings(left);
    expect(await told()).toBe(1);
  });

  it('someone who only leaves the project: the Owner is still told', async () => {
    await deliverSettings(await leaves());
    expect(await told()).toBe(1);
  });
});
