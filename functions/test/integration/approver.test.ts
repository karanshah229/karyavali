/**
 * KD-94 Approver on the emulators: a finished task waits and asks its approver, approving and
 * sending back, the backstop, repeats, rules, copies and moves, a bulk change, and an approver who
 * is changed, leaves, joins or gets another role.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  buildBulkChange,
  bulkPatch,
  completeTask,
  defaultColumns,
  moveTask,
  sendBackTask,
  setTaskApprover,
  type BulkItem,
  type Project,
  type Task,
} from '@karyavali/shared';
import { cleanup, clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

type Doc = Record<string, unknown>;
const P = 'kd94proj';
const Q = 'kd94other';
const columns = defaultColumns();
const id = (category: string) => columns.find((c) => c.category === category)?.id ?? '';
const [todo, doing, done] = [id('open'), id('in_progress'), id('done')];
const now = () => FieldValue.serverTimestamp() as unknown;

let owner: TestUser;
let ravi: TestUser;
let asha: TestUser;
let dormant: string;

const get = async (path: string) => (await db.doc(path).get()).data() ?? {};
const project = () => get(`projects/${P}`);
const task = (t: string, p = P) => get(`projects/${p}/tasks/${t}`);
const until = (path: string, ok: (d: Doc) => boolean, what: string) =>
  waitFor(async () => {
    const d = await get(path);
    return ok(d) ? d : null;
  }, what);
const inbox = async (who: TestUser, type: string) =>
  (await db.collection(`people/${who.pid}/inbox`).get()).docs
    .map((d) => d.data())
    .filter((r) => r.type === type);
const history = async (t: string, type: string) =>
  (await db.collection(`projects/${P}/tasks/${t}/audit`).get()).docs
    .map((d) => d.data())
    .filter((e) => e.type === type);

async function addTask(t: string, over: Doc = {}, by = owner) {
  await db.doc(`projects/${P}/tasks/${t}`).set({
    kind: 'task',
    title: `Task ${t}`,
    description: '',
    columnId: todo,
    statusCategory: 'open',
    order: 'a1',
    priority: null,
    tagIds: [],
    assigneeIds: [asha.pid],
    responsibleIds: [asha.pid],
    completion: { mode: 'any', doneBy: {} },
    creatorId: by.pid,
    parentId: null,
    ancestorIds: [],
    checklist: [],
    dueAt: null,
    archived: false,
    deletedAt: null,
    createdAt: now(),
    updatedAt: now(),
    lastModifiedBy: by.pid,
    ...over,
  });
  await until(`projects/${P}/tasks/${t}`, (d) => typeof d.number === 'number', `${t} numbered`);
}

/** As the app writes it. */
async function finish(t: string, who: TestUser) {
  const patch = completeTask(
    {
      project: (await project()) as unknown as Project<unknown>,
      task: (await task(t)) as unknown as Task<unknown>,
      actorId: who.pid,
      order: 'a1',
    },
    now(),
  );
  await db.doc(`projects/${P}/tasks/${t}`).update(patch);
}
const isDone = (t: string) =>
  until(`projects/${P}/tasks/${t}`, (d) => d.columnId === done, `${t} done`);
/** Its History entry is there, so the trigger has got that far; the gate comes just after. */
async function waits(t: string) {
  await waitFor(
    async () => (await history(t, 'completed_by')).some((e) => (e.meta as Doc).waitingFor),
    `${t} waits`,
  );
  expect((await task(t)).statusCategory).toBe('open');
}

async function setApprover(value: string | null) {
  await db
    .doc(`projects/${P}`)
    .update({ approver: value, lastModifiedBy: owner.pid, updatedAt: now() });
}
async function member(personId: string, role: string, state = 'active') {
  await db.doc(`projects/${P}/members/${personId}`).set({
    role,
    state,
    addedBy: owner.pid,
    addedAt: now(),
    via: 'invite',
  });
  await until(`projects/${P}`, (d) => (d.memberIds as string[]).includes(personId), 'member');
}

beforeAll(async () => {
  await clearFirestore();
  [owner, ravi, asha] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  for (const p of [P, Q]) {
    await db.doc(`projects/${p}`).set({
      name: p === P ? 'Home' : 'Shop',
      key: p === P ? 'HOME' : 'SHOP',
      nextNumber: 1,
      ownerId: p === P ? owner.pid : asha.pid,
      memberIds: [p === P ? owner.pid : asha.pid],
      columns,
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: owner.pid,
    });
    await db.doc(`projects/${p}/members/${p === P ? owner.pid : asha.pid}`).set({
      role: 'owner',
      state: 'active',
      addedBy: owner.pid,
      addedAt: now(),
      via: 'creator',
    });
  }
  await db.doc(`projects/${Q}/members/${ravi.pid}`).set({
    role: 'member',
    state: 'active',
    addedBy: asha.pid,
    addedAt: now(),
    via: 'invite',
  });
  await member(ravi.pid, 'member');
  await member(asha.pid, 'member');
  await setApprover(ravi.pid);
  await waitFor(async () => (await inbox(ravi, 'approver_changed')).length === 1, 'ravi told');
});
afterAll(async () => {
  await cleanup();
});

describe('finish, send back, finish, approve', () => {
  it('waits for the approver, who gets one row', async () => {
    await addTask('t1');
    await finish('t1', asha);
    await waits('t1');
    await waitFor(async () => (await inbox(ravi, 'approval_asked')).length === 1, 'asked');
    expect(await inbox(owner, 'approval_asked')).toEqual([]);
    expect((await get(`projectCards/${P}`)).approver).toBe(ravi.pid);
  });

  it('goes back with a reason, and is asked for again', async () => {
    await db.doc(`projects/${P}/tasks/t1`).update(sendBackTask(ravi.pid, 'The oven', now()));
    const [row] = await waitFor(async () => {
      const rows = await inbox(asha, 'sent_back');
      return rows.length ? rows : null;
    }, 'asha told');
    expect(row).toMatchObject({ excerpt: 'The oven', actorIds: [ravi.pid] });
    expect(await history('t1', 'sent_back')).toMatchObject([
      { new: 'The oven', actorId: ravi.pid },
    ]);
    await finish('t1', asha);
    await waitFor(async () => (await inbox(ravi, 'approval_asked')).length === 2, 'asked again');
  });

  it('is done when approved, and the note about sending back goes', async () => {
    await finish('t1', ravi);
    await isDone('t1');
    await until(`projects/${P}/tasks/t1`, (d) => d.sentBack === null, 'note cleared');
    expect(Object.keys(((await task('t1')).completion as Doc).doneBy as Doc)).toEqual([asha.pid]);
    const [row] = await waitFor(async () => {
      const rows = await inbox(asha, 'completed');
      return rows.length ? rows : null;
    }, 'approved row');
    expect((row?.meta as Doc).approved).toBe(true);
    const moved = await history('t1', 'status_moved');
    expect(moved.map((e) => (e.meta as Doc).approved)).toEqual([true]);
  });

  it('starts over when it leaves Done', async () => {
    await db.doc(`projects/${P}/tasks/t1`).update({
      columnId: doing,
      statusCategory: 'in_progress',
      lastModifiedBy: ravi.pid,
      updatedAt: now(),
    });
    await until(
      `projects/${P}/tasks/t1`,
      (d) => Object.keys((d.completion as Doc).doneBy as Doc).length === 0,
      'parts cleared',
    );
    expect(await inbox(ravi, 'approval_asked')).toHaveLength(2);
  });
});

describe('ways around it', () => {
  it('a new one in Done is there, but not done', async () => {
    await addTask('new', { columnId: done, statusCategory: 'done', lastModifiedBy: asha.pid });
    const t = await until(
      `projects/${P}/tasks/new`,
      (d) => (d.serverNote as Doc | null)?.code === 'approval_needed',
      'put back',
    );
    expect(t).toMatchObject({ columnId: todo, statusCategory: 'open' });
  });

  it('a deleted Status whose tasks become done', async () => {
    await db.doc(`projects/${P}`).update({
      'deletedColumns.gone': { name: 'Old', category: 'open', movedTo: done },
    });
    await addTask('late');
    await db
      .doc(`projects/${P}/tasks/late`)
      .update({ columnId: 'gone', lastModifiedBy: asha.pid, updatedAt: now() });
    await until(`projects/${P}/tasks/late`, (d) => d.columnId === todo, 'put back');
    expect((await task('late')).statusCategory).toBe('open');
  });

  it('a Done Status under another type is put back, without a trace', async () => {
    await addTask('lie');
    await db.doc(`projects/${P}/tasks/lie`).update({
      columnId: done,
      statusCategory: 'open',
      lastModifiedBy: asha.pid,
      updatedAt: now(),
    });
    await until(
      `projects/${P}/tasks/lie`,
      (d) => (d.serverNote as Doc | null)?.code === 'approval_needed',
      'put back',
    );
    expect(await task('lie')).toMatchObject({ columnId: todo, statusCategory: 'open' });
    expect(await history('lie', 'status_moved')).toEqual([]);
  });

  it('only the approver and the Owner move it to another project', async () => {
    await addTask('mv');
    const move = (who: TestUser) =>
      who.call('moveTask', { projectId: P, taskId: 'mv', toProjectId: Q });
    await expect(move(asha)).rejects.toThrow();
    expect((await task('mv')).movedTo).toBeUndefined();
    await move(ravi);
    expect((await task('mv', Q)).title).toBe('Task mv');
  });

  it('a rule skips finishing it and says why', async () => {
    await db.doc(`projects/${P}/rules/r1`).set({
      name: 'Finish',
      enabled: true,
      state: 'active',
      order: 'a0',
      trigger: { type: 'field_changed', field: 'priority' },
      conditions: [],
      actions: [{ kind: 'move', value: done }],
      createdBy: owner.pid,
      createdAt: now(),
      updatedAt: now(),
      lastModifiedBy: owner.pid,
    });
    await until(`projects/${P}`, (d) => d.activeRuleCount === 1, 'rule counted');
    await addTask('ruled');
    // By the approver: whoever starts it.
    await db.doc(`projects/${P}/tasks/ruled`).update({
      priority: 'high',
      lastModifiedBy: ravi.pid,
      updatedAt: now(),
    });
    const run = await waitFor(
      async () => (await db.collection(`projects/${P}/rules/r1/runs`).get()).docs[0]?.data(),
      'run',
    );
    expect(run).toMatchObject({ outcome: 'skipped', skipReason: 'needs_approval' });
    expect((await task('ruled')).columnId).toBe(todo);
    await db.doc(`projects/${P}/rules/r1`).delete();
  });
});

describe('repeats and copies', () => {
  it('the next one appears when this one is approved, with the same choice', async () => {
    const due = Timestamp.fromMillis(Date.now() + 86_400_000);
    await addTask('rep', {
      approver: ravi.pid,
      dueAt: due,
      dueHasTime: true,
      recurrence: {
        freq: 'daily',
        interval: 1,
        byWeekday: [],
        monthMode: 'day',
        ends: { type: 'never' },
        basis: 'due',
        tz: 'UTC',
        anchor: { day: due.toDate().getUTCDate() },
        seriesId: 'rep',
        index: 0,
      },
    });
    await finish('rep', asha);
    await waits('rep');
    expect(((await task('rep')).recurrence as Doc).nextTaskId).toBeUndefined();
    await finish('rep', ravi);
    const after = await until(
      `projects/${P}/tasks/rep`,
      (d) => !!(d.recurrence as Doc).nextTaskId,
      'next one',
    );
    const next = await task(String((after.recurrence as Doc).nextTaskId));
    expect(next).toMatchObject({ approver: ravi.pid, statusCategory: 'open' });
  });

  it("a copy keeps the task's own choice, which is no change to it", async () => {
    await addTask('orig', { approver: 'none' });
    await addTask('copy', { copyOf: { projectId: P, taskId: 'orig' } }, asha);
    await until(`projects/${P}/tasks/copy`, (d) => d.approver === 'none', 'carried');
    await waitFor(async () => (await history('copy', 'copied_from')).length === 1, 'copy history');
    expect(await history('copy', 'approver_changed')).toEqual([]);
  });
});

it('a bulk change asks once for all its tasks', async () => {
  const ids = ['b1', 'b2', 'b3'];
  for (const t of ids) await addTask(t);
  await db
    .doc(`people/${asha.pid}/bulkChanges/many`)
    .set(buildBulkChange<unknown>({ action: 'complete', expected: 3 }, now()));
  const p = (await project()) as unknown as NonNullable<BulkItem['project']>;
  const batch = db.batch();
  for (const t of ids)
    batch.update(
      db.doc(`projects/${P}/tasks/${t}`),
      bulkPatch<unknown>(
        'complete',
        {
          task: { ...(await task(t)), id: t, projectId: P } as BulkItem['task'],
          role: 'member',
          project: p,
        },
        { pid: asha.pid, bulkId: 'many', order: 'a1' },
        now(),
      ),
    );
  await batch.commit();
  const [row] = await waitFor(async () => {
    const rows = await inbox(ravi, 'approval_asked_tasks');
    return rows.length ? rows : null;
  }, 'one row');
  expect(row).toMatchObject({ meta: { taskCount: 3 } });
  for (const t of ids) expect((await task(t)).statusCategory).toBe('open');
});

describe('another approver', () => {
  const rowsWith = async (who: TestUser, count: number) =>
    (await inbox(who, 'approver_changed')).filter((r) => (r.meta as Doc).taskCount === count);

  it('waiting tasks go to the new one, in one row', async () => {
    await setApprover(owner.pid);
    // By the Owner themself: nothing to tell.
    await waitFor(async () => {
      const audit = await db.collection(`projects/${P}/audit`).get();
      return audit.docs.filter((d) => d.get('type') === 'approver_changed').length === 2;
    }, 'history');
    await setApprover(asha.pid);
    const [row] = await waitFor(async () => {
      const rows = await rowsWith(asha, 3);
      return rows.length ? rows : null;
    }, 'asha told');
    expect(row).toMatchObject({ actorIds: [], meta: { projectName: 'Home', taskList: true } });
    expect(await inbox(owner, 'approver_changed')).toEqual([]);
  });

  it('the Owner while the named person is a Viewer or has left, and then that person again', async () => {
    await member(asha.pid, 'viewer');
    await waitFor(async () => (await rowsWith(owner, 3)).length === 1, 'owner told');
    expect((await rowsWith(owner, 3))[0]?.meta).toMatchObject({ personId: asha.pid });
    expect((await project()).cannotApprove).toEqual([asha.pid]);
    await member(asha.pid, 'member');
    await waitFor(async () => (await rowsWith(asha, 3)).length === 2, 'asha again');
    await asha.call('leaveProject', { projectId: P });
    await waitFor(async () => (await rowsWith(owner, 3)).length === 2, 'owner again');
    expect((await project()).approver).toBe(asha.pid);
    // The Owner approves now.
    await finish('b1', owner);
    await isDone('b1');
  });

  it('someone not on Karyavali yet can be named; the Owner approves until they join', async () => {
    dormant = 'kd94dormant';
    await db.doc(`people/${dormant}`).set({ state: 'dormant' });
    await member(dormant, 'member', 'pending');
    await setApprover(dormant);
    await until(
      `projects/${P}`,
      (d) => ((d.cannotApprove as string[] | undefined) ?? []).includes(dormant),
      'listed',
    );
    await db.doc(`projects/${P}/members/${dormant}`).update({ state: 'active' });
    await waitFor(async () => {
      const rows = await db.collection(`people/${dormant}/inbox`).get();
      return rows.docs.some((d) => d.get('type') === 'approver_changed');
    }, 'told when they join');
  });

  it('without one, waiting tasks become done and nobody gets a row for each', async () => {
    await setApprover(null);
    await Promise.all([isDone('b2'), isDone('b3')]);
    expect((await task('b2')).serverNote).toMatchObject({ code: 'completed_by_all' });
    const moved = await waitFor(async () => {
      const list = await history('b2', 'status_moved');
      return list.length ? list : null;
    }, 'history');
    expect(moved[0]).toMatchObject({ actorId: owner.pid, meta: { reason: 'completed_by_all' } });
  });
});

it('one task whose approver becomes a Viewer, in a project that has no list yet', async () => {
  await addTask('solo', { assigneeIds: [owner.pid], responsibleIds: [owner.pid] });
  const patch = setTaskApprover(owner.pid, ravi.pid, now());
  await db.doc(`projects/${P}/tasks/solo`).update(patch);
  await db.doc(`projects/${P}`).update({ cannotApprove: FieldValue.delete() });
  await addTask('viewer', { approver: ravi.pid, approverBy: owner.pid });
  await finish('viewer', owner);
  const told = async () =>
    (await inbox(owner, 'approver_changed')).filter(
      (r) => (r.meta as Doc).personId === ravi.pid && (r.meta as Doc).taskCount === 1,
    );
  expect(await told()).toEqual([]);
  await member(ravi.pid, 'viewer');
  await waitFor(async () => (await told()).length === 1, 'owner told');
  await member(ravi.pid, 'member');
});

it('one task: the approver taken off, and a deleted choice above it', async () => {
  await addTask('one', { approver: ravi.pid });
  await finish('one', asha);
  await waits('one');
  await db.doc(`projects/${P}/tasks/one`).update(setTaskApprover(owner.pid, null, now()));
  await isDone('one');
  expect(await history('one', 'approver_changed')).toMatchObject([{ old: ravi.pid, new: null }]);
  // Without an approver everything works as before.
  await addTask('free');
  const p = (await project()) as unknown as Project<unknown>;
  const t = (await task('free')) as unknown as Task<unknown>;
  await db
    .doc(`projects/${P}/tasks/free`)
    .update(
      moveTask({ project: p, task: t, columnId: done, order: 'a1', actorId: asha.pid }, now()),
    );
  await isDone('free');
});
