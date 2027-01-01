/**
 * KD-103: whoever is assigned is in the project until removed, when events come twice, late or after
 * the removal. In the project without triggers: only the deliveries below happen. Then the backfill.
 */
import { ANN, BOB, change, run, taskDoc, ts, type Doc, type Event } from './repeated-helpers';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { defaultColumns } from '@karyavali/shared';
import { eraseTaskPerson, prepareTakeOut } from '../../src/collab/task-people';
import { backfillTaskPeople, undoTaskPeople } from '../../src/collab/task-people-backfill';
import { refreshProjectCard } from '../../src/collab/service';
import { onTaskWrite } from '../../src/handlers/tasks';
import { cleanup, db } from './helpers';

const CAT = 'cat';
const DAN = 'dan';
let n = 0;
let P = '';

const deliver = (e: Event) =>
  run(onTaskWrite, e, { projectId: e.path.split('/')[1], taskId: e.path.split('/')[3] });
const write = (id: string, o: Doc) => change(`projects/${P}/tasks/${id}`, o);
const create = (id: string, o: Doc) => write(id, taskDoc(o));
const card = async (p = P) => (await db.doc(`projectCards/${p}`).get()).data() ?? {};
const person = async (id: string, p = P) =>
  (await db.doc(`projects/${p}/taskPeople/${id}`).get()).data() ?? null;
const added = async (p = P) =>
  (await db.collection(`projects/${p}/audit`).where('type', '==', 'task_person_added').get()).docs;
const takeOut = (id: string) =>
  db.runTransaction(async (tx) => {
    (await prepareTakeOut(tx, db, P, id)).write(ANN);
  });

async function project(id: string, o: Doc = {}) {
  const memberIds = (o.memberIds ?? [ANN, BOB]) as string[];
  await db.doc(`projects/${id}`).set({
    name: 'Flat',
    key: 'FLT',
    nextNumber: 1,
    ownerId: ANN,
    memberIds,
    columns: defaultColumns(),
    tags: {},
    archived: false,
    lastModifiedBy: ANN,
    ...o,
  });
  for (const m of memberIds)
    await db
      .doc(`projects/${id}/members/${m}`)
      .set({ role: m === ANN ? 'owner' : 'member', state: 'active' });
}

beforeAll(async () => {
  // Other tests use this project too.
  for (const c of ['projects', 'projectCards']) await db.recursiveDelete(db.collection(c));
  for (const pid of [ANN, BOB, CAT, DAN]) await db.doc(`people/${pid}`).set({ state: 'active' });
});
beforeEach(async () => {
  P = `tp${++n}`;
  await project(P);
});
afterAll(cleanup);

describe('assigning', () => {
  it('adds who is not a member, once, and never to memberIds', async () => {
    const e = await create('t', { assigneeIds: [BOB, CAT] });
    await deliver(e);
    await deliver(e);
    expect(await person(CAT)).toMatchObject({
      personId: CAT,
      state: 'in',
      by: ANN,
      taskId: 't',
      via: 'assignment',
    });
    expect(await person(BOB)).toBeNull();
    expect(await card()).toMatchObject({
      taskPeopleIds: [CAT],
      taskAccessIds: [CAT],
      memberIds: [ANN, BOB],
      accessIds: [ANN, BOB, CAT],
    });
    const rows = await added();
    expect(rows.map((d) => d.data())).toMatchObject([
      { actorId: ANN, actorKind: 'user', new: CAT, meta: { personId: CAT, taskId: 't' } },
    ]);
    expect((await db.doc(`projects/${P}`).get()).get('memberIds')).toEqual([ANN, BOB]);
    expect((await db.doc(`projects/${P}/members/${CAT}`).get()).exists).toBe(false);
  });

  it('two events at once add two people', async () => {
    const a = await create('a', { assigneeIds: [CAT] });
    const b = await create('b', { assigneeIds: [DAN] });
    await Promise.all([deliver(a), deliver(b)]);
    expect((await card()).taskPeopleIds).toEqual([CAT, DAN]);
  });

  it('stays after the last task: unassigned, done or deleted', async () => {
    await deliver(await create('t', { assigneeIds: [CAT] }));
    await deliver(await write('t', { assigneeIds: [], responsibleIds: [ANN] }));
    expect(await card()).toMatchObject({
      taskPeopleIds: [CAT],
      taskAccessIds: [],
      accessIds: [ANN, BOB, CAT],
    });
  });

  it('a rule adds too, for the person who started it', async () => {
    const stamp = { ruleId: 'r', ruleName: 'R', depth: 1, causeActorId: BOB, causeEventId: 'x' };
    await deliver(await create('t', {}));
    await deliver(await write('t', { assigneeIds: [CAT], lastAutomation: stamp }));
    expect((await person(CAT))?.state).toBe('in');
  });

  it('nobody in the Personal project, a project being deleted, or without an account', async () => {
    await project('personal_ann', { memberIds: [ANN], personal: true });
    await deliver(await change('projects/personal_ann/tasks/t', taskDoc({ assigneeIds: [CAT] })));
    expect(await person(CAT, 'personal_ann')).toBeNull();
    expect((await card('personal_ann')).taskAccessIds).toEqual([CAT]);

    await deliver(await create('t', { assigneeIds: ['ghost'] }));
    expect(await person('ghost')).toBeNull();

    await db.doc(`projects/${P}`).update({ deletingAt: ts() });
    await deliver(await create('u', { assigneeIds: [DAN] }));
    expect(await person(DAN)).toBeNull();
  });
});

describe('after a removal', () => {
  it('an event from before it does not bring them back, a new assignment does', async () => {
    const first = await create('t', { assigneeIds: [CAT] });
    await deliver(first);
    const late = await create('u', { assigneeIds: [CAT] });
    await takeOut(CAT);
    await deliver(late);
    await deliver(first);
    expect((await person(CAT))?.state).toBe('out');
    // The tasks are still theirs, so they can open those; the project is not in their list.
    expect(await card()).toMatchObject({ taskPeopleIds: [], taskAccessIds: [CAT] });

    await deliver(await create('v', { assigneeIds: [CAT] }));
    expect((await person(CAT))?.state).toBe('in');
    expect((await card()).taskPeopleIds).toEqual([CAT]);
  });

  it('a member who was removed stays out when an assignment arrives late', async () => {
    const late = await create('t', { assigneeIds: [BOB] });
    await takeOut(BOB);
    await db.doc(`projects/${P}/members/${BOB}`).delete();
    await db.doc(`projects/${P}`).update({ memberIds: [ANN] });
    await deliver(late);
    expect((await person(BOB))?.state).toBe('out');
    expect((await card()).taskPeopleIds).toEqual([]);
  });

  it('the next task of a repeat does not bring them back, and adds someone new', async () => {
    await deliver(await create('t', { assigneeIds: [CAT] }));
    await takeOut(CAT);
    await deliver(await create('next', { assigneeIds: [CAT, DAN], serverOrigin: 'recurrence' }));
    expect((await person(CAT))?.state).toBe('out');
    expect((await person(DAN))?.state).toBe('in');
  });

  it('a restored task does not bring them back', async () => {
    await deliver(await create('t', { assigneeIds: [CAT] }));
    await deliver(await write('t', { deletedAt: ts() }));
    await takeOut(CAT);
    await deliver(await write('t', { deletedAt: null }));
    expect((await person(CAT))?.state).toBe('out');
  });
});

it('a deleted account leaves nothing behind, and a late event brings nothing back', async () => {
  const e = await create('t', { assigneeIds: [DAN] });
  await deliver(e);
  await db.doc(`people/${DAN}`).delete();
  await eraseTaskPerson(db, DAN);
  await deliver(e);
  expect(await person(DAN)).toBeNull();
  expect((await card()).taskPeopleIds).toEqual([]);
  await db.doc(`people/${DAN}`).set({ state: 'active' });
});

it('the card is rebuilt from `taskPeople`, whatever it says', async () => {
  await deliver(await create('t', { assigneeIds: [CAT] }));
  await db.doc(`projectCards/${P}`).update({ taskPeopleIds: [], accessIds: [ANN, BOB] });
  await refreshProjectCard(db, P);
  expect(await card()).toMatchObject({ taskPeopleIds: [CAT], accessIds: [ANN, BOB, CAT] });
});

describe('the backfill', () => {
  const script = (...args: string[]) =>
    execFileSync(
      process.execPath,
      ['scripts/task-people-backfill.mjs', '--project', 'demo-repeated-events', ...args],
      {
        cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
        encoding: 'utf8',
      },
    );
  beforeAll(async () => {
    for (const c of ['projects', 'projectCards']) await db.recursiveDelete(db.collection(c));
  });

  it('adds who has a task, once, and undoes only that', async () => {
    await db.recursiveDelete(db.collection('projects'));
    await project('one');
    await project('two', { archived: true });
    await project('personal_ann', { memberIds: [ANN], personal: true });
    const tasks: Record<string, Doc> = {
      'one/tasks/a': { assigneeIds: [BOB, CAT] },
      'one/tasks/b': { assigneeIds: [CAT, 'ghost'], statusCategory: 'done' },
      'one/tasks/gone': { assigneeIds: [DAN], deletedAt: ts() },
      'one/tasks/linked': { assigneeIds: [DAN], kind: 'mirror' },
      'two/tasks/a': { assigneeIds: [CAT, DAN], archived: true },
      'personal_ann/tasks/a': { assigneeIds: [CAT] },
    };
    for (const [at, o] of Object.entries(tasks)) await db.doc(`projects/${at}`).set(taskDoc(o));
    // Removed since the functions are live: stays out.
    await db
      .doc(`projects/two/taskPeople/${DAN}`)
      .set({ personId: DAN, state: 'out', at: ts(), by: ANN, taskId: null, via: 'assignment' });

    const lines: string[] = [];
    const dry = await backfillTaskPeople(db, { write: false, log: (l) => lines.push(l) });
    expect(dry).toEqual({ projects: 2, withPeople: 2, todo: 2, written: 0, skipped: 0 });
    expect(lines.sort()).toEqual(['one + cat', 'two + cat']);
    expect(await person(CAT, 'one')).toBeNull();

    expect(script('--write')).toContain('written 2');
    expect(await person(CAT, 'one')).toMatchObject({ state: 'in', via: 'backfill' });
    expect(await card('one')).toMatchObject({ taskPeopleIds: [CAT], memberIds: [ANN, BOB] });
    expect((await card('two')).taskPeopleIds).toEqual([CAT]);
    expect(await person(CAT, 'personal_ann')).toBeNull();
    expect((await person(DAN, 'two'))?.state).toBe('out');
    expect(await added('one')).toHaveLength(0);
    expect(await backfillTaskPeople(db, { write: true })).toMatchObject({ todo: 0, written: 0 });

    // Someone assigned in the normal way meanwhile is not part of the undo.
    P = 'one';
    await deliver(await create('c', { assigneeIds: [DAN] }));
    expect(await undoTaskPeople(db, { write: false })).toMatchObject({ todo: 2, written: 0 });
    expect(script('--undo', '--write', '--verbose')).toContain('one - cat');
    expect(await person(CAT, 'one')).toBeNull();
    expect((await card('one')).taskPeopleIds).toEqual([DAN]);
    expect((await card('two')).taskPeopleIds).toEqual([]);
  });

  it('refuses a project it does not know', () => {
    expect(() =>
      execFileSync(process.execPath, ['scripts/task-people-backfill.mjs', '--project', 'other'], {
        cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
        stdio: 'pipe',
      }),
    ).toThrow();
  });
});
