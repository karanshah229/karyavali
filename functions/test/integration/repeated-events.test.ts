/**
 * KD-48: no task event is lost, so Firestore delivers one again after a failure, up to an hour
 * later. The handlers are called here with the same event twice, or late. This runs in a project
 * of its own that has no triggers, so only the deliveries below happen.
 */
import './no-triggers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDatabase } from 'firebase-admin/database';
import { Timestamp } from 'firebase-admin/firestore';
import { defaultColumns, presenceKey, presencePaths, relationDocId } from '@karyavali/shared';
import { onRelationWrite } from '../../src/handlers/relations';
import { onTaskWrite } from '../../src/handlers/tasks';
import { sendBulkChange, storeBulkPart } from '../../src/notify/bulk';
import { deliver as notify, syncUnread } from '../../src/notify/service';
import type { NotifyEvent } from '../../src/notify/plan';
import { assignTaskNumber } from '../../src/projects/service';
import { cleanup, db } from './helpers';
import { ANN, BOB, change, run, taskDoc, ts, type Doc, type Event } from './repeated-helpers';

let n = 0;
let P = '';
const task = (id: string) => db.doc(`projects/${P}/tasks/${id}`);
const data = async (id: string): Promise<Doc> => (await task(id).get()).data() ?? {};

const changeTask = (id: string, write: Doc | null) => change(`projects/${P}/tasks/${id}`, write);

const deliver = (e: Event) => run(onTaskWrite, e, { projectId: P, taskId: e.path.split('/')[3] });
const deliverLink = (e: Event) =>
  run(onRelationWrite, e, {
    projectId: P,
    taskId: e.path.split('/')[3],
    relationId: e.path.split('/')[5],
  });

const history = async (id: string) =>
  (await task(id).collection('audit').orderBy('at').get()).docs.map((d) => ({
    id: d.id,
    ...(d.data() as { type: string; field: string | null; new: unknown; at: Timestamp }),
  }));
const inbox = async (pid: string) => (await db.collection(`people/${pid}/inbox`).get()).docs;
const kinds = async (id: string) => (await history(id)).map((h) => h.type);

async function create(id: string, o: Doc = {}): Promise<Event> {
  const e = await changeTask(id, taskDoc(o));
  await deliver(e);
  return e;
}

beforeAll(async () => {
  for (const pid of [ANN, BOB]) await db.doc(`people/${pid}`).set({ state: 'active' });
});
beforeEach(async () => {
  P = `p${++n}`;
  for (const pid of [ANN, BOB]) await db.recursiveDelete(db.collection(`people/${pid}/inbox`));
  await db.doc(`projects/${P}`).set({
    name: 'Flat',
    key: 'FLT',
    nextNumber: 1,
    ownerId: ANN,
    memberIds: [ANN, BOB],
    columns: defaultColumns(),
    tags: {},
    archived: false,
    lastModifiedBy: ANN,
  });
});
afterAll(cleanup);

describe('the same event twice', () => {
  it('creates one History entry, one number and one Inbox row, and keeps the time', async () => {
    const e = await create('t', { assigneeIds: [BOB] });
    const first = await history('t');
    expect((await data('t')).number).toBe(1);
    expect((await data('t')).responsibleIds).toEqual([BOB]);
    await deliver(e);
    const again = await history('t');
    expect(again).toHaveLength(first.length);
    expect(again[0]!.at.isEqual(first[0]!.at)).toBe(true);
    expect((await data('t')).number).toBe(1);
    expect((await db.doc(`projects/${P}`).get()).get('nextNumber')).toBe(2);
    expect(await inbox(BOB)).toHaveLength(1);
  });

  it('tells no one again after the shared row was read', async () => {
    await create('t', { assigneeIds: [BOB] });
    const doing = await changeTask('t', { columnId: 'doing', statusCategory: 'in_progress' });
    await deliver(doing);
    const review = await changeTask('t', { columnId: 'todo', statusCategory: 'open' });
    await deliver(review);
    const rows = await inbox(BOB);
    for (const r of rows) await r.ref.update({ readAt: ts() });
    await deliver(review);
    expect(await inbox(BOB)).toHaveLength(rows.length);
  });

  it('adds no second entry for a description that was joined to an earlier one', async () => {
    await create('t');
    await deliver(await changeTask('t', { description: 'a' }));
    const typed = await changeTask('t', { description: 'ab' });
    await deliver(typed);
    await deliver(await changeTask('t', { title: 'Paint door' }));
    const count = (await history('t')).length;
    await deliver(typed);
    expect(await history('t')).toHaveLength(count);
  });

  it('a repeat: writes what a first run did not get to', async () => {
    const due = Timestamp.fromMillis(Date.now() + 86_400_000);
    await create('t', {
      dueAt: due,
      dueHasTime: true,
      recurrence: {
        freq: 'daily',
        interval: 1,
        byWeekday: [],
        monthMode: 'day',
        ends: { type: 'never', on: null, count: null },
        basis: 'due',
        tz: 'Asia/Kolkata',
        anchor: { day: null, month: null, week: null, weekday: null, time: null },
        seriesId: 't',
        index: 0,
        nextTaskId: null,
        lastOne: false,
        previousTaskId: null,
        previousShortId: null,
      },
    });
    const done = await changeTask('t', { columnId: 'done', statusCategory: 'done' });
    await deliver(done);
    const spawned = (await history('t')).filter((h) => h.type === 'recurrence_spawned');
    expect(spawned).toHaveLength(1);
    // As if the function stopped right after the next task was made.
    await task('t').collection('audit').doc(spawned[0]!.id).delete();
    await deliver(done);
    await deliver(done);
    const after = (await history('t')).filter((h) => h.type === 'recurrence_spawned');
    expect(after.map((h) => ({ ...h, at: 0 }))).toEqual(spawned.map((h) => ({ ...h, at: 0 })));
    expect((await db.collection(`projects/${P}/tasks`).get()).size).toBe(2);
  });

  it('a copy: a relation removed since stays removed', async () => {
    await create('orig');
    const e = await create('copy', { copyOf: { projectId: P, taskId: 'orig' } });
    const link = task('copy').collection('links').doc(relationDocId(P, 'orig'));
    expect((await link.get()).get('type')).toBe('clones');
    await link.update({ deletedAt: ts() });
    await deliver(e);
    expect((await link.get()).get('deletedAt')).not.toBeNull();
    expect((await kinds('orig')).filter((t) => t === 'copy_made')).toHaveLength(1);
  });
});

describe('a late event does not undo a newer change', () => {
  it('deleted, then restored', async () => {
    await create('t');
    await create('sub', { parentId: 't', ancestorIds: ['t'] });
    const del = await changeTask('t', { deletedAt: ts() });
    await deliver(await changeTask('t', { deletedAt: null }));
    await deliver(del);
    expect((await data('sub')).deletedAt).toBeNull();
  });

  it('completed by all, then reopened', async () => {
    await create('t', { assigneeIds: [BOB], responsibleIds: [BOB] });
    const all = { mode: 'any', doneBy: { [BOB]: Timestamp.now() } };
    const done = await changeTask('t', { completion: all, lastModifiedBy: BOB });
    await deliver(done);
    expect((await data('t')).columnId).toBe('done');
    await deliver(
      await changeTask('t', {
        columnId: 'todo',
        statusCategory: 'open',
        completion: { mode: 'any', doneBy: {} },
      }),
    );
    await deliver(done);
    expect((await data('t')).columnId).toBe('todo');
  });

  it('assignees: responsibleIds and who may see presence follow the task as it is now', async () => {
    const e = await changeTask('t', taskDoc({ assigneeIds: ['guest'] }));
    await deliver(await changeTask('t', { assigneeIds: [BOB] }));
    await deliver(e);
    expect((await data('t')).responsibleIds).toEqual([BOB]);
    const list = await getDatabase()
      .ref(presencePaths.access(presenceKey(P, 't')))
      .get();
    expect(Object.keys((list.val() ?? {}) as Doc).sort()).toEqual([ANN, BOB]);
  });

  it('a task that is gone: ends without an error', async () => {
    const e = await changeTask('t', taskDoc({ responsibleIds: [] }));
    await task('t').delete();
    await deliver(e);
    expect((await task('t').get()).exists).toBe(false);
  });

  it('a project that is gone: leaves nothing behind', async () => {
    const e = await changeTask('t', taskDoc());
    await db.recursiveDelete(db.doc(`projects/${P}`));
    await deliver(e);
    expect(await history('t')).toHaveLength(0);
  });

  it('a relation added, then removed', async () => {
    await create('a');
    await create('b');
    const path = `projects/${P}/tasks/a/links/${relationDocId(P, 'b')}`;
    const add = await change(path, {
      type: 'relates_to',
      otherProjectId: P,
      otherTaskId: 'b',
      createdBy: ANN,
      createdAt: ts(),
      updatedAt: ts(),
      deletedAt: null,
      lastModifiedBy: ANN,
    });
    await deliverLink(add);
    await deliverLink(add);
    for (const id of ['a', 'b'])
      expect((await kinds(id)).filter((t) => t === 'link_added')).toHaveLength(1);
    await deliverLink(await change(path, { deletedAt: ts() }));
    await deliverLink(add);
    const other = await task('b').collection('links').doc(relationDocId(P, 'a')).get();
    expect(other.get('deletedAt')).not.toBeNull();
  });

  it('a task with a relation deleted, then restored: the late delete changes nothing (KD-85)', async () => {
    await create('a');
    await create('b');
    const [ab, ba] = [
      `projects/${P}/tasks/a/links/${relationDocId(P, 'b')}`,
      `projects/${P}/tasks/b/links/${relationDocId(P, 'a')}`,
    ] as const;
    await deliverLink(
      await change(ab, {
        type: 'relates_to',
        otherProjectId: P,
        otherTaskId: 'b',
        createdBy: ANN,
        createdAt: ts(),
        updatedAt: ts(),
        deletedAt: null,
        lastModifiedBy: ANN,
      }),
    );
    const live = async (path: string) => (await db.doc(path).get()).get('deletedAt') === null;
    const gone = await changeTask('b', { deletedAt: ts() });
    const before = await db.doc(ab).get();
    await deliver(gone);
    await deliver(gone);
    expect([await live(ab), await live(ba)]).toEqual([false, true]);
    // The event of the server's own write is no removal by a person.
    const own: Event = { id: 'ev-own', path: ab, before, after: await db.doc(ab).get() };
    await deliverLink(own);
    expect([await live(ab), await live(ba)]).toEqual([false, true]);

    await deliver(await changeTask('b', { deletedAt: null }));
    await deliver(gone);
    await deliverLink(own);
    expect([await live(ab), await live(ba)]).toEqual([true, true]);
    expect((await kinds('a')).filter((t) => t.startsWith('link_'))).toEqual(['link_added']);
  });

  describe('a task deleted for good with a live relation (KD-85)', () => {
    /** `a` is blocked by `b`, both sides live and counted. */
    const relate = async () => {
      await create('a');
      await create('b');
      const [ab, ba] = [
        `projects/${P}/tasks/a/links/${relationDocId(P, 'b')}`,
        `projects/${P}/tasks/b/links/${relationDocId(P, 'a')}`,
      ] as const;
      await deliverLink(
        await change(ab, {
          type: 'blocked_by',
          otherProjectId: P,
          otherTaskId: 'b',
          createdBy: ANN,
          createdAt: ts(),
          updatedAt: ts(),
          deletedAt: null,
          lastModifiedBy: ANN,
        }),
      );
      expect(await data('a')).toMatchObject({ blockedByIds: ['b'], openBlockerCount: 1 });
      return { ab, ba, b: `projects/${P}/tasks/b` };
    };
    const nothingLeft = async (ab: string) => {
      expect((await db.doc(ab).get()).exists).toBe(false);
      expect(await data('a')).toMatchObject({
        blockedByIds: [],
        openBlockerIds: [],
        openBlockerCount: 0,
      });
    };

    it('the relation first, its event while the task is still there', async () => {
      const { ab, ba, b } = await relate();
      await deliverLink(await change(ba, null));
      const gone = await change(b, null);
      await deliver(gone);
      await nothingLeft(ab);
      await deliver(gone);
      await nothingLeft(ab);
    });

    it('the task first, its event while the relation is still there', async () => {
      const { ab, ba, b } = await relate();
      await deliver(await change(b, null));
      await deliverLink(await change(ba, null));
      await nothingLeft(ab);
    });

    it('both gone before any event, in either order of delivery', async () => {
      for (const linkFirst of [true, false]) {
        const { ab, ba, b } = await relate();
        const link = await change(ba, null);
        const gone = await change(b, null);
        await (linkFirst ? deliverLink(link) : deliver(gone));
        await (linkFirst ? deliver(gone) : deliverLink(link));
        await nothingLeft(ab);
      }
    });

    it('with its whole project, or while its account is being deleted', async () => {
      for (const whole of [true, false]) {
        const { ab, ba, b } = await relate();
        // The other side is in a project that stays.
        const far = `projects/${P}-far${whole}/tasks/x`;
        await db.doc(far).set(taskDoc({ blockedByIds: ['b'], openBlockerCount: 1 }));
        const side = `${far}/links/${relationDocId(P, 'b')}`;
        await db.doc(side).set({ ...(await db.doc(ab).get()).data() });
        await deliverLink(await change(ba, null));
        const gone = await change(b, null);
        const project = db.doc(`projects/${P}`);
        const kept = (await project.get()).data() as Doc;
        if (whole) await project.delete();
        else await project.update({ deletingAt: ts() });
        await deliver(gone);
        expect((await db.doc(side).get()).exists).toBe(false);
        expect((await db.doc(far).get()).get('openBlockerCount')).toBe(0);
        await project.set(kept);
      }
    });

    it('a moved task: its old place going away touches no relation', async () => {
      const { ab, ba, b } = await relate();
      await change(b, { movedTo: { projectId: 'elsewhere', taskId: 'b' }, deletedAt: ts() });
      await deliverLink(await change(ba, null));
      await deliver(await change(b, null));
      expect((await db.doc(ab).get()).get('deletedAt')).toBeNull();
    });
  });

  it('an event older than an hour is left alone', async () => {
    const e = await changeTask('t', taskDoc());
    await deliver({ ...e, time: new Date(Date.now() - 61 * 60_000).toISOString() });
    expect(await history('t')).toHaveLength(0);
  });
});

describe('notifications', () => {
  const assigned = (pid: string, taskId: string): NotifyEvent => ({
    type: 'assigned',
    recipientId: pid,
    actorId: ANN,
    projectId: P,
    taskId,
    meta: { taskTitle: taskId },
  });

  it('a bulk change whose sending failed is sent by the repeated event', async () => {
    const ref = db.doc(`people/${ANN}/bulkChanges/b${n}`);
    await ref.set({ action: 'assign', expected: 2, state: 'open', createdAt: ts() });
    await storeBulkPart(db, ref, { projectId: P, taskId: 'a', events: [assigned(BOB, 'a')] });
    const last = { projectId: P, taskId: 'b', events: [assigned(BOB, 'b')] };
    const broken = new Proxy(db, {
      get: (o, k) => {
        if (k === 'runTransaction' && failing) {
          return (fn: never) =>
            ++calls === 2 ? Promise.reject(new Error('down')) : o.runTransaction(fn);
        }
        const v = Reflect.get(o, k) as unknown;
        return typeof v === 'function' ? (v.bind(o) as unknown) : v;
      },
    });
    let calls = 0;
    let failing = true;
    await expect(storeBulkPart(broken, ref, last)).rejects.toThrow();
    failing = false;
    await storeBulkPart(db, ref, last);
    const rows = await inbox(BOB);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.get('meta.taskCount')).toBe(2);
    expect((await ref.get()).get('state')).toBe('sent');
    expect(await sendBulkChange(db, ref)).toBe('sent');
    expect(await inbox(BOB)).toHaveLength(1);
  });

  it('the unread count is right after 60 rows at once', async () => {
    await Promise.all(
      Array.from({ length: 60 }, async (_, i) => {
        await notify(db, [assigned(BOB, `x${i}`)], { eventKey: `row${n}_${i}` });
        await syncUnread(db, BOB);
      }),
    );
    expect((await db.doc(`people/${BOB}`).get()).get('inboxUnread')).toBe(60);
  });
});

describe('many tasks at once', () => {
  it('300 tasks get 300 numbers, none twice and none left out', async () => {
    const ids = Array.from({ length: 300 }, (_, i) => `t${i}`);
    const batch = db.batch();
    for (const id of ids) batch.set(task(id), taskDoc());
    await batch.commit();
    const start = Date.now();
    // Also asked for twice, as a repeated event does.
    await Promise.all([...ids, ...ids.slice(0, 50)].map((id) => assignTaskNumber(db, P, id)));
    const numbers = (await db.getAll(...ids.map(task))).map((s) => s.get('number') as number);
    expect([...numbers].sort((a, b) => a - b)).toEqual(ids.map((_, i) => i + 1));
    expect((await db.doc(`projects/${P}`).get()).get('nextNumber')).toBe(301);
    expect(Date.now() - start).toBeLessThan(20_000);
  });

  it('60 subtasks completed at once: the parent counts are right', async () => {
    await create('parent');
    const subs = Array.from({ length: 60 }, (_, i) => `s${i}`);
    const events = await Promise.all(
      subs.map((id) => changeTask(id, taskDoc({ parentId: 'parent', ancestorIds: ['parent'] }))),
    );
    await Promise.all(events.map(deliver));
    expect(await data('parent')).toMatchObject({ subtaskCount: 60, subtaskDoneCount: 0 });
    await Promise.all(
      subs.map(async (id) =>
        deliver(await changeTask(id, { columnId: 'done', statusCategory: 'done' })),
      ),
    );
    expect(await data('parent')).toMatchObject({ subtaskCount: 60, subtaskDoneCount: 60 });
  });
});
