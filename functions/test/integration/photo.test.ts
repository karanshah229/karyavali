/**
 * KD-91 Needs a photo on the emulators: the photo that arrives finishes a part, with and without an
 * approver; one that never came, was deleted or was replaced; the switch; copies, repeats, moves.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getApps } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import {
  buildAttachment,
  completeTask,
  defaultColumns,
  finishWithPhoto,
  photoUploaded,
  sendBackTask,
  setNeedsPhoto,
  type Project,
  type Task,
} from '@karyavali/shared';
import {
  cleanup,
  clearFirestore,
  db,
  nextPhone,
  PROJECT_ID,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

type Doc = Record<string, unknown>;
const P = 'kd91photo';
const Q = 'kd91other';
const columns = defaultColumns();
const id = (category: string) => columns.find((c) => c.category === category)?.id ?? '';
const [todo, doing, done] = [id('open'), id('in_progress'), id('done')];
const now = () => FieldValue.serverTimestamp() as unknown;

let owner: TestUser;
let ravi: TestUser;
let asha: TestUser;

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

const bucket = () => getStorage(getApps()[0]).bucket(`${PROJECT_ID}.appspot.com`);
const photos = async (t: string) => ((await task(t)).completion as Doc).photos ?? {};
const doneBy = async (t: string) => Object.keys(((await task(t)).completion as Doc).doneBy as Doc);
const att = (t: string, a: string) => db.doc(`projects/${P}/tasks/${t}/attachments/${a}`);

/** The photo and the part, in one save, as the app writes them. */
async function take(t: string, who: TestUser, a: string) {
  const batch = db.batch();
  batch.set(
    att(t, a),
    buildAttachment<unknown>(
      {
        projectId: P,
        taskId: t,
        attachmentId: a,
        uploaderId: who.pid,
        name: 'photo.jpg',
        mime: 'image/jpeg',
        size: 5,
        width: 10,
        height: 10,
      },
      now(),
    ) as unknown as Doc,
  );
  batch.update(db.doc(`projects/${P}/tasks/${t}`), finishWithPhoto(who.pid, a, now()));
  await batch.commit();
}
/** The upload, and the app saying so. */
async function arrives(t: string, who: TestUser, a: string, file = true) {
  if (file) await bucket().file(`attachments/${P}/${t}/${a}/file`).save('photo');
  await att(t, a).update(photoUploaded(who.pid, now()));
}
const remove = (t: string, a: string, who: TestUser) =>
  att(t, a).update({ deletedAt: now(), updatedAt: now(), lastModifiedBy: who.pid });
/** Long enough for a trigger that should do nothing. */
const quiet = () => new Promise((r) => setTimeout(r, 2500));

beforeAll(async () => {
  await clearFirestore();
  [owner, ravi, asha] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  for (const [p, name, key] of [
    [P, 'Home', 'HOME'],
    [Q, 'Shop', 'SHOP'],
  ] as const) {
    await db.doc(`projects/${p}`).set({
      name,
      key,
      nextNumber: 1,
      ownerId: owner.pid,
      memberIds: [owner.pid],
      columns,
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: owner.pid,
    });
    await db.doc(`projects/${p}/members/${owner.pid}`).set({
      role: 'owner',
      state: 'active',
      addedBy: owner.pid,
      addedAt: now(),
      via: 'creator',
    });
  }
  await member(ravi.pid, 'member');
  await member(asha.pid, 'member');
});
afterAll(async () => {
  await cleanup();
});

const needs = { needsPhoto: true };

describe('without an approver', () => {
  it('is done when the photo has arrived, by the person who took it', async () => {
    await addTask('p1', needs);
    await take('p1', asha, 'a1');
    await quiet();
    expect((await task('p1')).statusCategory).toBe('open');
    expect(await doneBy('p1')).toEqual([]);
    await arrives('p1', asha, 'a1');
    await isDone('p1');
    const [entry] = await waitFor(async () => {
      const e = await history('p1', 'completed_by');
      return e.length ? e : null;
    }, 'history');
    expect(entry).toMatchObject({ actorId: asha.pid, new: asha.pid });
    const [moved] = await waitFor(async () => {
      const e = await history('p1', 'status_moved');
      return e.length ? e : null;
    }, 'moved');
    expect((moved?.meta as Doc).noPhoto).toBeUndefined();
    await waitFor(async () => (await inbox(owner, 'completed')).length === 1, 'creator told');
  });

  it('a photo deleted afterwards leaves it done', async () => {
    await remove('p1', 'a1', asha);
    await waitFor(async () => (await history('p1', 'attachment_removed')).length === 1, 'history');
    await quiet();
    expect((await task('p1')).statusCategory).toBe('done');
    expect(await photos('p1')).toEqual({ [asha.pid]: 'a1' });
  });

  it('does not believe an upload that is not there', async () => {
    await addTask('p2', needs);
    await take('p2', asha, 'a1');
    await arrives('p2', asha, 'a1', false);
    await quiet();
    expect(await doneBy('p2')).toEqual([]);
  });

  it('a photo deleted before it arrived opens the part, and the next one counts', async () => {
    await addTask('p3', needs);
    await take('p3', asha, 'a1');
    await remove('p3', 'a1', asha);
    await until(
      `projects/${P}/tasks/p3`,
      (d) => Object.keys((d.completion as Doc).photos as Doc).length === 0,
      'open again',
    );
    await take('p3', asha, 'a2');
    await arrives('p3', asha, 'a2');
    await isDone('p3');
  });

  it('a photo that was replaced does not finish it', async () => {
    await addTask('p4', needs);
    await take('p4', asha, 'a1');
    await take('p4', asha, 'a2');
    await arrives('p4', asha, 'a1');
    await quiet();
    expect(await doneBy('p4')).toEqual([]);
    expect(await photos('p4')).toEqual({ [asha.pid]: 'a2' });
  });

  it('the Owner finishes it without, and History says so', async () => {
    await addTask('p5', needs);
    await finish('p5', owner);
    const [moved] = await waitFor(async () => {
      const e = await history('p5', 'status_moved');
      return e.length ? e : null;
    }, 'moved');
    expect((moved?.meta as Doc).noPhoto).toBe(true);
  });

  it('goes back when an app puts it in Done under another type', async () => {
    await addTask('p6', needs);
    await db.doc(`projects/${P}/tasks/p6`).update({
      columnId: done,
      statusCategory: 'open',
      lastModifiedBy: asha.pid,
      updatedAt: now(),
    });
    await until(
      `projects/${P}/tasks/p6`,
      (d) => (d.serverNote as Doc | undefined)?.code === 'approval_needed',
      'put back',
    );
    expect(await task('p6')).toMatchObject({ columnId: todo, statusCategory: 'open' });
  });

  it('reopening drops the photos, also from an app that does not know them', async () => {
    await addTask('p7', needs);
    await take('p7', asha, 'a1');
    await arrives('p7', asha, 'a1');
    await isDone('p7');
    await db.doc(`projects/${P}/tasks/p7`).update({
      columnId: doing,
      statusCategory: 'in_progress',
      'completion.doneBy': {},
      lastModifiedBy: owner.pid,
      updatedAt: now(),
    });
    await until(
      `projects/${P}/tasks/p7`,
      (d) => Object.keys((d.completion as Doc).photos as Doc).length === 0,
      'photos gone',
    );
    expect((await task('p7')).columnId).toBe(doing);
  });
});

describe('everyone completes', () => {
  const both = () => ({
    ...needs,
    assigneeIds: [asha.pid, ravi.pid],
    responsibleIds: [asha.pid, ravi.pid],
    completion: { mode: 'all', doneBy: {} },
  });
  it('takes one photo from each', async () => {
    await addTask('e1', both());
    await take('e1', asha, 'a1');
    await arrives('e1', asha, 'a1');
    await waitFor(async () => (await doneBy('e1')).length === 1, 'one part');
    expect((await task('e1')).statusCategory).toBe('open');
    await take('e1', ravi, 'r1');
    await arrives('e1', ravi, 'r1');
    await isDone('e1');
  });

  it('a photo deleted after its part opens that part again', async () => {
    await addTask('e2', both());
    await take('e2', asha, 'a1');
    await arrives('e2', asha, 'a1');
    await waitFor(async () => (await doneBy('e2')).length === 1, 'one part');
    await remove('e2', 'a1', owner);
    await waitFor(async () => (await doneBy('e2')).length === 0, 'open again');
    const [undone] = await waitFor(async () => {
      const e = await history('e2', 'completion_undone');
      return e.length ? e : null;
    }, 'history');
    expect(undone).toMatchObject({ actorId: owner.pid, old: asha.pid });
  });
});

describe('the switch', () => {
  it('turned off while a photo is on its way: that person had finished', async () => {
    await addTask('s1', needs);
    await take('s1', asha, 'a1');
    await db.doc(`projects/${P}/tasks/s1`).update(setNeedsPhoto(owner.pid, false, now()));
    await isDone('s1');
    expect(await doneBy('s1')).toEqual([asha.pid]);
    expect(await history('s1', 'field_changed')).toMatchObject([
      { field: 'needsPhoto', old: true, new: false, actorId: owner.pid },
    ]);
  });
});

describe('with an approver', () => {
  it('asks once the photo is there; sent back, it takes a new one', async () => {
    await setApprover(ravi.pid);
    await addTask('w1', needs);
    await take('w1', asha, 'a1');
    await quiet();
    expect(await inbox(ravi, 'approval_asked')).toEqual([]);
    await arrives('w1', asha, 'a1');
    await waits('w1');
    await waitFor(async () => (await inbox(ravi, 'approval_asked')).length === 1, 'asked');
    await db.doc(`projects/${P}/tasks/w1`).update(sendBackTask(ravi.pid, null, now(), true));
    await until(
      `projects/${P}/tasks/w1`,
      (d) => Object.keys((d.completion as Doc).photos as Doc).length === 0,
      'sent back',
    );
    await take('w1', asha, 'a2');
    await arrives('w1', asha, 'a2');
    await waitFor(async () => (await inbox(ravi, 'approval_asked')).length === 2, 'asked again');
    await finish('w1', ravi);
    await isDone('w1');
    const moved = await waitFor(async () => {
      const e = await history('w1', 'status_moved');
      return e.length ? e : null;
    }, 'moved');
    expect(moved[0]?.meta as Doc).toMatchObject({ approved: true });
    expect((moved[0]?.meta as Doc).noPhoto).toBeUndefined();
  });

  it("is done with the approver's own photo", async () => {
    await addTask('w2', needs);
    await take('w2', ravi, 'r1');
    await arrives('w2', ravi, 'r1');
    await isDone('w2');
    await setApprover(null);
  });
});

describe('tasks made from it', () => {
  it('the next repeat needs a photo too, and has none', async () => {
    const due = Timestamp.fromDate(new Date('2026-12-28T12:00:00Z'));
    await addTask('r1', {
      ...needs,
      dueAt: due,
      dueHasTime: false,
      dueDate: '2026-12-28',
      recurrence: {
        freq: 'daily',
        interval: 1,
        byWeekday: [],
        monthMode: 'day',
        ends: { type: 'never' },
        basis: 'due',
        tz: 'Asia/Kolkata',
        anchor: { day: 28 },
        seriesId: 'r1',
        index: 0,
      },
    });
    await take('r1', asha, 'a1');
    await arrives('r1', asha, 'a1');
    await isDone('r1');
    const next = await until(
      `projects/${P}/tasks/r1`,
      (d) => typeof (d.recurrence as Doc | null)?.nextTaskId === 'string',
      'next one',
    );
    const id = (next.recurrence as Doc).nextTaskId as string;
    const made = await until(`projects/${P}/tasks/${id}`, (d) => d.kind === 'task', 'made');
    expect(made.needsPhoto).toBe(true);
    expect((made.completion as Doc).photos ?? {}).toEqual({});
  });

  it('moves out only with its creator or the Owner, without the photo on its way', async () => {
    await db.doc(`projects/${Q}/members/${asha.pid}`).set({
      role: 'member',
      state: 'active',
      addedBy: owner.pid,
      addedAt: now(),
      via: 'invite',
    });
    await until(`projects/${Q}`, (d) => (d.memberIds as string[]).includes(asha.pid), 'member');
    await addTask('m1', needs);
    await take('m1', asha, 'a1');
    const move = (who: TestUser) =>
      who.call('moveTask', { projectId: P, taskId: 'm1', toProjectId: Q });
    await expect(move(asha)).rejects.toThrow(/creator/);
    await move(owner);
    const there = await task('m1', Q);
    expect(there.needsPhoto).toBe(true);
    expect((there.completion as Doc).photos).toEqual({});
  });
});
