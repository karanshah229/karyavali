/**
 * KD-94 Approver for everything you own, on the emulators: the setting is copied to the projects a
 * person owns (now, new ones, and with another Owner), "No approver" and a project's own choice win
 * over it, the person named is told once, and a new number or a deleted account takes over.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, type Timestamp } from 'firebase-admin/firestore';
import {
  completeTask,
  defaultColumns,
  setAccountApprover,
  type Project,
  type Task,
} from '@karyavali/shared';
import { cleanup, clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

type Doc = Record<string, unknown>;
const columns = defaultColumns();
const id = (category: string) => columns.find((c) => c.category === category)?.id ?? '';
const now = () => FieldValue.serverTimestamp() as unknown;
/** Home: ravi and asha are Members. Shop: only asha. Club: both, and says No approver itself. */
const [HOME, SHOP, CLUB] = ['acchome', 'accshop', 'accclub'];

let owner: TestUser;
let ravi: TestUser;
let asha: TestUser;

const get = async (path: string) => (await db.doc(path).get()).data() ?? {};
const project = (p: string) => get(`projects/${p}`);
const until = (path: string, ok: (d: Doc) => boolean, what: string) =>
  waitFor(async () => {
    const d = await get(path);
    return ok(d) ? d : null;
  }, what);
const copied = (p: string, who: string | undefined) =>
  until(`projects/${p}`, (d) => d.ownerApprover === who, `${p} says ${who ?? 'nobody'}`);
const oldestFirst = (field: string) => (a: Doc, b: Doc) =>
  (a[field] as Timestamp).toMillis() - (b[field] as Timestamp).toMillis();
const told = async (who: TestUser) =>
  (await db.collection(`people/${who.pid}/inbox`).get()).docs
    .map((d) => d.data())
    .filter((r) => r.type === 'approver_changed')
    .sort(oldestFirst('createdAt'));
const toldTimes = (who: TestUser, n: number) =>
  waitFor(async () => {
    const rows = await told(who);
    return rows.length >= n ? rows : null;
  }, `${n} rows`);
const history = async (p: string) =>
  (await db.collection(`projects/${p}/audit`).get()).docs
    .map((d) => d.data())
    .filter((e) => e.type === 'approver_changed')
    .sort(oldestFirst('at'));
/** Long enough for a row that should not come. */
const quiet = () => new Promise((r) => setTimeout(r, 2500));

const setAccount = (who: TestUser, approver: string | null) =>
  db.doc(`people/${who.pid}/prefs/main`).set(setAccountApprover(approver, now()), { merge: true });

async function makeProject(p: string, by: TestUser, members: TestUser[], over: Doc = {}) {
  await db.doc(`projects/${p}`).set({
    name: p,
    key: p.slice(3, 7).toUpperCase(),
    nextNumber: 1,
    ownerId: by.pid,
    memberIds: [by.pid],
    columns,
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    createdAt: now(),
    updatedAt: now(),
    lastModifiedBy: by.pid,
    ...over,
  });
  await member(p, by.pid, 'owner', by);
  for (const m of members) await member(p, m.pid, 'member', by);
}
async function member(p: string, personId: string, role: string, by: TestUser, state = 'active') {
  await db.doc(`projects/${p}/members/${personId}`).set({
    role,
    state,
    addedBy: by.pid,
    addedAt: now(),
    via: role === 'owner' ? 'creator' : 'invite',
  });
  await until(`projects/${p}`, (d) => (d.memberIds as string[]).includes(personId), 'member');
}
async function addTask(p: string, t: string) {
  await db.doc(`projects/${p}/tasks/${t}`).set({
    kind: 'task',
    title: `Task ${t}`,
    description: '',
    columnId: id('open'),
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
  });
  await until(`projects/${p}/tasks/${t}`, (d) => typeof d.number === 'number', `${t} numbered`);
}
async function finish(p: string, t: string, who: TestUser) {
  await db.doc(`projects/${p}/tasks/${t}`).update(
    completeTask(
      {
        project: (await project(p)) as unknown as Project<unknown>,
        task: (await get(`projects/${p}/tasks/${t}`)) as unknown as Task<unknown>,
        actorId: who.pid,
        order: 'a1',
      },
      now(),
    ),
  );
}
const isDone = (p: string, t: string) =>
  until(`projects/${p}/tasks/${t}`, (d) => d.statusCategory === 'done', `${t} done`);
const asked = (who: TestUser, t: string) =>
  waitFor(
    async () =>
      (await db.collection(`people/${who.pid}/inbox`).get()).docs.some(
        (d) => d.get('type') === 'approval_asked' && d.get('taskId') === t,
      ),
    `asked about ${t}`,
  );

beforeAll(async () => {
  await clearFirestore();
  [owner, ravi, asha] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await makeProject(HOME, owner, [ravi, asha]);
  await makeProject(SHOP, owner, [asha]);
  await makeProject(CLUB, owner, [ravi, asha], { approver: 'none' });
});
afterAll(async () => {
  await cleanup();
});

describe('naming someone on the account', () => {
  it('is copied to every project the person owns, and told once', async () => {
    await setAccount(owner, ravi.pid);
    await Promise.all([HOME, SHOP, CLUB, `personal_${owner.pid}`].map((p) => copied(p, ravi.pid)));
    // In one write, cards too, so that the Owner's phone reads its whole lists again only once.
    const written = await db.getAll(
      ...[HOME, SHOP, CLUB].flatMap((p) => [db.doc(`projects/${p}`), db.doc(`projectCards/${p}`)]),
    );
    expect(new Set(written.map((d) => d.updateTime?.toMillis())).size).toBe(1);
    const rows = await toldTimes(ravi, 1);
    expect(rows).toMatchObject([{ projectId: HOME, taskId: null, actorIds: [] }]);
    expect((rows[0]?.meta as Doc).projectCount).toBeUndefined();
    await quiet();
    expect(await told(ravi)).toHaveLength(1);
    // Where ravi can't approve the Owner does: they chose it, so nothing to tell.
    expect(await told(owner)).toEqual([]);
    expect((await get(`projectCards/${HOME}`)).ownerApprover).toBe(ravi.pid);
    // Projects of others are left alone.
    expect((await project(`personal_${ravi.pid}`)).ownerApprover).toBeUndefined();
  });

  it('is in the History of projects it counts in, as the Owner account', async () => {
    const [entry] = await waitFor(async () => {
      const list = await history(HOME);
      return list.length ? list : null;
    }, 'history');
    expect(entry).toMatchObject({
      old: null,
      new: ravi.pid,
      meta: { account: true },
      actorId: owner.pid,
    });
    expect(await history(CLUB)).toEqual([]);
  });

  it('finished tasks wait for that person, for the Owner where they are not', async () => {
    await Promise.all([addTask(HOME, 'h1'), addTask(SHOP, 's1'), addTask(CLUB, 'c1')]);
    await Promise.all([
      finish(HOME, 'h1', asha),
      finish(SHOP, 's1', asha),
      finish(CLUB, 'c1', asha),
    ]);
    await Promise.all([asked(ravi, 'h1'), asked(owner, 's1'), isDone(CLUB, 'c1')]);
    expect((await get(`projects/${HOME}/tasks/h1`)).statusCategory).toBe('open');
    await finish(HOME, 'h1', ravi);
    await isDone(HOME, 'h1');
  });

  it('counts in a new project, where that person approves once added', async () => {
    await makeProject('accnew', owner, []);
    await copied('accnew', ravi.pid);
    await member('accnew', ravi.pid, 'member', owner);
    const rows = await toldTimes(ravi, 2);
    expect(rows[1]).toMatchObject({ projectId: 'accnew' });
  });
});

describe('changing it', () => {
  it('one row for all projects; tasks that wait have a row of their own', async () => {
    await addTask(HOME, 'h2');
    await finish(HOME, 'h2', asha);
    await asked(ravi, 'h2');
    await member('accnew', asha.pid, 'member', owner);
    await makeProject('accfour', owner, [asha]);
    await copied('accfour', ravi.pid);
    await setAccount(owner, asha.pid);
    // Home has h2, Shop has s1: two rows. The two others share one.
    const rows = await toldTimes(asha, 3);
    await quiet();
    expect(await told(asha)).toHaveLength(3);
    const counts = rows.map((r) => (r.meta as Doc).taskCount ?? 0).sort();
    expect(counts).toEqual([0, 1, 1]);
    expect(rows.find((r) => !(r.meta as Doc).taskCount)?.meta).toMatchObject({ projectCount: 2 });
  });

  it('to nobody: waiting tasks are done, by the Owner, and the copies go', async () => {
    await setAccount(owner, null);
    await Promise.all([isDone(HOME, 'h2'), isDone(SHOP, 's1')]);
    expect((await get(`projects/${HOME}/tasks/h2`)).lastModifiedBy).toBe(owner.pid);
    await Promise.all([HOME, SHOP, CLUB].map((p) => copied(p, undefined)));
    // Missing, not null: the rules read null as someone.
    expect('ownerApprover' in (await project(HOME))).toBe(false);
  });
});

it('another Owner: their account counts from then on', async () => {
  await setAccount(owner, owner.pid);
  await copied(HOME, owner.pid);
  await setAccount(asha, ravi.pid);
  await copied(`personal_${asha.pid}`, ravi.pid);
  await owner.call('transferOwnership', { projectId: HOME, toPersonId: asha.pid });
  expect(await project(HOME)).toMatchObject({ ownerId: asha.pid, ownerApprover: ravi.pid });
  await owner.call('transferOwnership', { projectId: SHOP, toPersonId: asha.pid });
  await setAccount(asha, null);
  await copied(HOME, undefined);
  // The old Owner's account no longer reaches it.
  await setAccount(owner, ravi.pid);
  await copied(CLUB, ravi.pid);
  await quiet();
  expect((await project(HOME)).ownerApprover).toBeUndefined();
});

it('a new number takes the place of the old one', async () => {
  const { personId: old } = await asha.call<{ personId: string }>('ensureDormantPerson', {
    phone: nextPhone(),
  });
  await makeProject('accnum', owner, []);
  await member('accnum', old, 'member', owner, 'pending');
  await setAccount(owner, old);
  await copied('accnum', old);
  // Not made by the Owner, so their record is not simply given the new number.
  const { toPersonId } = await owner.call<{ toPersonId: string }>('reassignPerson', {
    fromPersonId: old,
    toPhoneE164: nextPhone(),
    scope: 'all_mine',
  });
  expect(toPersonId).not.toBe(old);
  expect((await get(`people/${owner.pid}/prefs/main`)).approver).toBe(toPersonId);
  expect((await project('accnum')).ownerApprover).toBe(toPersonId);
  await copied(CLUB, toPersonId);
});

it('someone who deletes their account: the person whose account it is approves, and is told', async () => {
  await member('accnum', ravi.pid, 'member', owner);
  await setAccount(owner, ravi.pid);
  await copied('accnum', ravi.pid);
  const before = (await told(owner)).length;
  await ravi.call('deleteAccount', { confirm: 'DELETE' });
  expect((await get(`people/${owner.pid}/prefs/main`)).approver).toBe(owner.pid);
  await copied('accnum', owner.pid);
  await waitFor(async () => (await told(owner)).length > before, 'owner told');
  await quiet();
  expect(await told(owner)).toHaveLength(before + 1);
});
