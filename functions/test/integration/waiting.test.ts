/**
 * KD-91 slice 4 on the emulators: `waitingFor` follows a task and its approver, one query finds
 * everything a person has to approve, the daily summary counts it, and a nudge reaches the approver.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { defaultColumns, sendBackTask } from '@karyavali/shared';
import { sendDigestTo } from '../../src/notify/digest';
import { nudgeTask } from '../../src/notify/nudge';
import { nudgeProject } from '../../src/notify/nudge-tasks';
import type { PushSender } from '../../src/notify/service';
import { cleanup, clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

type Doc = Record<string, unknown>;
const P = 'kd91home';
const Q = 'kd91shop';
const columns = defaultColumns();
const todo = columns.find((c) => c.category === 'open')?.id ?? '';
const done = columns.find((c) => c.category === 'done')?.id ?? '';
const now = () => FieldValue.serverTimestamp();
const sender: PushSender = (m) =>
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  Promise.resolve(m.tokens.map((token) => ({ token, ok: true })));

let owner: TestUser;
let ravi: TestUser;
let asha: TestUser;

const ref = (t: string, p = P) => db.doc(`projects/${p}/tasks/${t}`);
const waitingFor = async (t: string, p = P) =>
  ((await ref(t, p).get()).get('waitingFor') ?? null) as string | null;
const until = (t: string, who: string | null, p = P) =>
  waitFor(async () => (await waitingFor(t, p)) === who, `${t} waits for ${who}`);
const write = (t: string, patch: Doc, by: TestUser, p = P) =>
  ref(t, p).update({ ...patch, lastModifiedBy: by.pid, updatedAt: now() });
const finish = (t: string, p = P) =>
  write(t, { [`completion.doneBy.${asha.pid}`]: now() }, asha, p);
const rows = async (who: TestUser, type: string) =>
  (await db.collection(`people/${who.pid}/inbox`).get()).docs
    .map((d): Doc => ({ id: d.id, ...d.data() }))
    .filter((r) => r.type === type);

async function addTask(t: string, over: Doc = {}, p = P) {
  await ref(t, p).set({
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
    creatorId: owner.pid,
    parentId: null,
    ancestorIds: [],
    checklist: [],
    dueAt: null,
    archived: false,
    deletedAt: null,
    createdAt: now(),
    updatedAt: now(),
    lastModifiedBy: owner.pid,
    ...over,
  });
  await waitFor(
    async () => typeof (await ref(t, p).get()).get('number') === 'number',
    `${t} numbered`,
  );
}

beforeAll(async () => {
  await clearFirestore();
  [owner, ravi, asha] = (await Promise.all(
    Array.from({ length: 3 }, () => signUp(nextPhone())),
  )) as [TestUser, TestUser, TestUser];
  for (const [p, name] of [
    [P, 'Home'],
    [Q, 'Shop'],
  ] as const) {
    const batch = db.batch();
    const people = { [owner.pid]: 'owner', [ravi.pid]: 'member', [asha.pid]: 'member' };
    batch.set(db.doc(`projects/${p}`), {
      name,
      key: name.toUpperCase(),
      nextNumber: 1,
      ownerId: owner.pid,
      memberIds: Object.keys(people).sort(),
      columns,
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      approver: ravi.pid,
      cannotApprove: [],
      lastModifiedBy: owner.pid,
    });
    for (const [pid, role] of Object.entries(people))
      batch.set(db.doc(`projects/${p}/members/${pid}`), {
        role,
        state: 'active',
        addedBy: owner.pid,
        addedAt: now(),
        via: 'invite',
      });
    await batch.commit();
  }
});
afterAll(async () => {
  await cleanup();
});

describe('whose approval a task waits for', () => {
  it('is there from finishing until it is sent back or approved', async () => {
    await addTask('t1');
    expect(await waitingFor('t1')).toBeNull();
    await finish('t1');
    await until('t1', ravi.pid);
    await ref('t1').update(sendBackTask(ravi.pid, null, now()) as Doc);
    await until('t1', null);
    await finish('t1');
    await until('t1', ravi.pid);
    await write('t1', { columnId: done, statusCategory: 'done' }, ravi);
    await until('t1', null);
    // It is no change to the task: nothing about it in History.
    const audit = await ref('t1').collection('audit').get();
    expect(audit.docs.filter((d) => d.get('field') === 'waitingFor')).toEqual([]);
  });

  it('goes with an archived or deleted task, and comes back with it', async () => {
    await addTask('t2');
    await finish('t2');
    await until('t2', ravi.pid);
    await write('t2', { archived: true }, owner);
    await until('t2', null);
    await write('t2', { archived: false }, owner);
    await until('t2', ravi.pid);
    await write('t2', { deletedAt: now() }, owner);
    await until('t2', null);
    await write('t2', { deletedAt: null }, owner);
    await until('t2', ravi.pid);
  });

  it('follows who approves: another role, another person, its own approver', async () => {
    await addTask('own', { approver: owner.pid, approverBy: owner.pid });
    await finish('own');
    await until('own', owner.pid);
    const role = (r: string) => db.doc(`projects/${P}/members/${ravi.pid}`).update({ role: r });
    await role('viewer');
    await until('t2', owner.pid);
    await role('member');
    await until('t2', ravi.pid);
    const approver = (pid: string | null) =>
      db
        .doc(`projects/${P}`)
        .update({ approver: pid, lastModifiedBy: owner.pid, updatedAt: now() });
    await approver(owner.pid);
    await until('t2', owner.pid);
    await approver(ravi.pid);
    await until('t2', ravi.pid);
    expect(await waitingFor('own')).toBe(owner.pid);
  });
});

describe('the daily summary of an approver', () => {
  const summary = async (who: TestUser) => {
    const id = await sendDigestTo(db, who.pid, Date.now(), sender);
    return id ? ((await db.doc(`people/${who.pid}/inbox/${id}`).get()).data() as Doc) : null;
  };

  it('counts what they can approve in every project, and nothing else', async () => {
    await addTask('late', { dueAt: Timestamp.fromMillis(Date.now() + 9 * 86_400_000) }, Q);
    await finish('late', Q);
    await until('late', ravi.pid, Q);
    // Stale for a moment: it waits for the Owner, whatever the task still says.
    await db.doc(`projects/${P}/tasks/own`).update({ waitingFor: ravi.pid });
    const row = await summary(ravi);
    expect(row?.excerpt).toBe('To approve: Task late and Task t2');
    expect(row?.meta).toMatchObject({ approvals: 2, dueToday: 0, overdue: 0 });
    await until('own', owner.pid);
    expect((await summary(asha))?.meta ?? {}).not.toHaveProperty('approvals');
  });

  it('leaves out archived projects', async () => {
    const old = await rows(ravi, 'daily_summary');
    await Promise.all(old.map((r) => db.doc(`people/${ravi.pid}/inbox/${String(r.id)}`).delete()));
    await db.doc(`projects/${Q}`).update({ archived: true, lastModifiedBy: owner.pid });
    expect((await summary(ravi))?.meta).toMatchObject({ approvals: 1 });
    await db.doc(`projects/${Q}`).update({ archived: false, lastModifiedBy: owner.pid });
  });
});

it('the daily summary leaves out what I created for nobody, except in Personal (KD-99)', async () => {
  const alone = await signUp(nextPhone());
  const due = {
    ...{ assigneeIds: [], responsibleIds: [alone.pid], creatorId: alone.pid },
    ...{ dueAt: Timestamp.fromMillis(Date.now() - 2 * 86_400_000) },
  };
  await addTask('nobody', due);
  expect(await sendDigestTo(db, alone.pid, Date.now(), sender)).toBeNull();
  await addTask('own1', due, `personal_${alone.pid}`);
  await sendDigestTo(db, alone.pid, Date.now(), sender);
  const [row] = await rows(alone, 'daily_summary');
  expect(row?.meta).toMatchObject({ overdue: 1, overdueTitles: ['Task own1'] });
});

describe('a nudge about a task that waits', () => {
  it('goes to the approver, from the person who finished it', async () => {
    const input = { projectId: P, taskId: 't2', sender };
    const result = await nudgeTask(db, { ...input, callerId: asha.pid });
    expect(result).toEqual({ ok: true, nudgedIds: [ravi.pid], notOnAppIds: [] });
    const [row] = await rows(ravi, 'nudged');
    expect(row).toMatchObject({ taskId: 't2', actorIds: [asha.pid], meta: { toApprove: true } });
    expect(await rows(asha, 'nudged')).toEqual([]);
    await expect(nudgeTask(db, { ...input, callerId: asha.pid })).rejects.toMatchObject({
      code: 'already_nudged',
    });
    await expect(nudgeTask(db, { ...input, callerId: ravi.pid })).rejects.toMatchObject({
      code: 'no_assignees',
    });
  });

  it('"Nudge everyone" gives the approver one row that lists the tasks', async () => {
    await addTask('t3');
    await finish('t3');
    await until('t3', ravi.pid);
    await addTask('open1');
    const result = await nudgeProject(db, { callerId: owner.pid, projectId: P, sender });
    expect(result.nudgedIds.sort()).toEqual([asha.pid, ravi.pid].sort());
    const [row] = await rows(ravi, 'nudged_tasks');
    expect(row).toMatchObject({ meta: { toApprove: true, taskCount: 2, taskList: true } });
    const [theirs] = await rows(asha, 'nudged_tasks');
    expect(theirs?.meta).not.toHaveProperty('toApprove');
  });
});

it('the account names someone who is a Viewer here: it waits for the Owner', async () => {
  const project = db.doc(`projects/${Q}`);
  await db.doc(`projects/${Q}/members/${ravi.pid}`).update({ role: 'viewer' });
  await until('late', owner.pid, Q);
  await project.update({ approver: FieldValue.delete(), ownerApprover: owner.pid });
  // As in a project from before KD-94: nobody has noted who can't approve.
  await project.update({ cannotApprove: FieldValue.delete(), ownerApprover: ravi.pid });
  await waitFor(
    async () => ((await project.get()).get('cannotApprove') as string[] | undefined)?.length === 1,
    'noted',
  );
  await until('late', owner.pid, Q);
});

it('no approver any more: what waited is done, and waits for nobody', async () => {
  await db.doc(`projects/${Q}`).update({
    approver: null,
    ownerApprover: null,
    lastModifiedBy: owner.pid,
    updatedAt: now(),
  });
  await waitFor(async () => (await ref('late', Q).get()).get('columnId') === done, 'late done');
  await until('late', null, Q);
});
