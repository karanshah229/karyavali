import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addChecklistItem,
  buildNewProject,
  buildNewTask,
  buildPin,
  defaultColumns,
  editTask,
  moveTask,
  pinId,
  restoreTask,
  setTaskArchived,
  softDeleteTask,
} from '@karyavali/shared';

const PROJECT_ID = 'demo-karyavali';
let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

// alice owns P; bob is a Member; vera a Viewer; mallory has no access;
// carol is assigned to Q/T2 without being a member of Q.
const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;
const anon = (): Firestore => env.unauthenticatedContext().firestore() as unknown as Firestore;
const noPid = (): Firestore =>
  env.authenticatedContext('uid-nopid').firestore() as unknown as Firestore;

function project(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Home',
    description: null,
    key: 'HOME',
    nextNumber: 1,
    ownerId: 'alice',
    memberIds: ['alice'],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    lastModifiedBy: 'alice',
    ...overrides,
  };
}

function task(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Buy milk',
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    responsibleIds: ['bob'],
    completion: { mode: 'any', doneBy: {} },
    creatorId: 'bob',
    archived: false,
    dueHasTime: false,
    lastModifiedBy: 'bob',
    ...overrides,
  };
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      ...hostPort('FIRESTORE_EMULATOR_HOST', '127.0.0.1:28080'),
      rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'),
    },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'people/alice'), {
      state: 'active',
      phoneE164: '+919800000001',
      phoneKey: 'k1',
      authUid: 'uid-alice',
    });
    await setDoc(doc(db, 'peoplePublic/alice'), {
      state: 'active',
      displayName: 'Alice',
      avatarUrl: null,
      phoneMasked: '+91 98000-XXXXX',
    });
    await setDoc(doc(db, 'phoneKeys/k1'), { personId: 'alice' });
    await setDoc(
      doc(db, 'projects/P'),
      project({ nextNumber: 5, memberIds: ['alice', 'bob', 'vera'] }),
    );
    await setDoc(doc(db, 'projects/P/members/alice'), {
      role: 'owner',
      state: 'active',
      addedBy: 'alice',
      via: 'creator',
    });
    await setDoc(doc(db, 'projects/P/members/bob'), {
      role: 'member',
      state: 'active',
      addedBy: 'alice',
      via: 'invite',
    });
    await setDoc(doc(db, 'projects/P/members/vera'), {
      role: 'viewer',
      state: 'active',
      addedBy: 'alice',
      via: 'invite',
    });
    await setDoc(doc(db, 'projects/P/tasks/T1'), task({ number: 1, assigneeIds: ['bob'] }));
    await setDoc(doc(db, 'projects/P/tasks/T1/comments/c1'), {
      authorId: 'bob',
      body: 'hi',
      lastModifiedBy: 'bob',
    });
    await setDoc(doc(db, 'projects/P/tasks/T1/audit/e1'), { type: 'task_created', actorId: 'bob' });
    await setDoc(
      doc(db, 'projects/Q'),
      project({ ownerId: 'zed', memberIds: ['zed'], key: 'Q', lastModifiedBy: 'zed' }),
    );
    await setDoc(doc(db, 'projects/Q/members/zed'), {
      role: 'owner',
      state: 'active',
      addedBy: 'zed',
      via: 'creator',
    });
    await setDoc(
      doc(db, 'projects/Q/tasks/T2'),
      task({
        assigneeIds: ['carol', 'dina'],
        responsibleIds: ['carol', 'dina'],
        creatorId: 'zed',
        lastModifiedBy: 'zed',
        checklist: [{ id: 'a', text: 'Call shop', done: false }],
        completion: { mode: 'all', doneBy: { dina: 1 } },
      }),
    );
    await setDoc(doc(db, 'projects/Q/tasks/T2/audit/e1'), { type: 'task_created', actorId: 'zed' });
  });
});

describe('people', () => {
  it("own record readable, others' not, never writable", async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice')));
    await assertFails(getDoc(doc(as('bob'), 'people/alice')));
    await assertFails(getDoc(doc(anon(), 'people/alice')));
    await assertFails(getDoc(doc(noPid(), 'people/alice')));
    await assertFails(updateDoc(doc(as('alice'), 'people/alice'), { displayName: 'Hacker' }));
    await assertFails(setDoc(doc(as('bob'), 'people/bob'), { state: 'active' }));
  });

  // devices, inbox, prefs and savedFilters have validated rules since M2b (firestore.m2b.rules.test.ts).
  it('user-owned subcollections are owner-only', async () => {
    const group = { name: 'Family', memberPersonIds: ['bob'] };
    await assertSucceeds(setDoc(doc(as('alice'), 'people/alice/groups/x'), group));
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/groups/x')));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/groups/x')));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/groups/y'), group));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/groups/z'), { a: 1 }));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/secrets/x'), { a: 1 }));
  });

  it('manual contacts are owner-only and validated', async () => {
    const ok = {
      name: 'Ravi',
      phoneE164: '+919812345678',
      deviceContactId: '42',
      numberLabel: 'mobile',
    };
    await assertSucceeds(setDoc(doc(as('alice'), 'people/alice/contacts/c1'), ok));
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/contacts/c1')));
    await assertSucceeds(
      updateDoc(doc(as('alice'), 'people/alice/contacts/c1'), { name: 'Ravi K' }),
    );
    await assertFails(getDoc(doc(as('bob'), 'people/alice/contacts/c1')));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/contacts/c2'), ok));
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/contacts/c3'), { ...ok, phoneE164: '98123' }),
    );
    await assertFails(setDoc(doc(as('alice'), 'people/alice/contacts/c4'), { ...ok, name: '' }));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/contacts/c5'), { ...ok, extra: true }));
    await assertSucceeds(deleteDoc(doc(as('alice'), 'people/alice/contacts/c1')));
  });
});

describe('peoplePublic and phoneKeys', () => {
  it('peoplePublic is readable when signed in and never writable', async () => {
    await assertSucceeds(getDoc(doc(as('bob'), 'peoplePublic/alice')));
    await assertSucceeds(getDoc(doc(noPid(), 'peoplePublic/alice')));
    await assertFails(getDoc(doc(anon(), 'peoplePublic/alice')));
    await assertFails(setDoc(doc(as('alice'), 'peoplePublic/alice'), { displayName: 'X' }));
  });
  it('phoneKeys are server-only', async () => {
    await assertFails(getDoc(doc(as('alice'), 'phoneKeys/k1')));
    await assertFails(setDoc(doc(as('alice'), 'phoneKeys/k2'), { personId: 'alice' }));
  });
});

describe('projects', () => {
  it('listeners on a project that is not created yet are allowed and reveal nothing', async () => {
    // Offline-first create: the app listens before its batch commits.
    await assertSucceeds(getDoc(doc(as('alice'), 'projects/NEW')));
    await assertSucceeds(getDocs(collection(as('alice'), 'projects/NEW/tasks')));
    await assertSucceeds(getDocs(collection(as('alice'), 'projects/NEW/members')));
    await assertFails(getDoc(doc(anon(), 'projects/NEW')));
    // Existing projects are unaffected: non-members are still denied.
    await assertFails(getDocs(collection(as('mallory'), 'projects/P/tasks')));
    await assertFails(getDocs(collection(as('mallory'), 'projects/P/members')));
  });

  it('members read, others do not; my-projects query works', async () => {
    await assertSucceeds(getDoc(doc(as('vera'), 'projects/P')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P')));
    await assertFails(getDoc(doc(anon(), 'projects/P')));
    await assertSucceeds(
      getDocs(
        query(collection(as('bob'), 'projects'), where('memberIds', 'array-contains', 'bob')),
      ),
    );
    await assertFails(getDocs(collection(as('bob'), 'projects')));
  });

  function createBatch(
    db: Firestore,
    id: string,
    data: Record<string, unknown>,
    withMember = true,
  ) {
    const b = writeBatch(db);
    b.set(doc(db, `projects/${id}`), data);
    if (withMember)
      b.set(doc(db, `projects/${id}/members/mallory`), {
        role: 'owner',
        state: 'active',
        addedBy: 'mallory',
        addedAt: serverTimestamp(),
        via: 'creator',
      });
    return b.commit();
  }
  const mine = (o: Record<string, unknown> = {}) =>
    project({ ownerId: 'mallory', memberIds: ['mallory'], lastModifiedBy: 'mallory', ...o });

  it('create needs the owner member doc in the same batch', async () => {
    await assertSucceeds(createBatch(as('mallory'), 'N1', mine()));
    await assertFails(createBatch(as('mallory'), 'N2', mine(), false));
  });

  it('create validates owner, members, counter and fields', async () => {
    await assertFails(createBatch(as('mallory'), 'N3', mine({ memberIds: ['mallory', 'bob'] })));
    await assertFails(createBatch(as('mallory'), 'N4', mine({ ownerId: 'bob' })));
    await assertFails(createBatch(as('mallory'), 'N5', mine({ nextNumber: 99 })));
    await assertFails(createBatch(as('mallory'), 'N6', mine({ lastModifiedBy: 'bob' })));
    await assertFails(createBatch(as('mallory'), 'N7', mine({ key: 'lower' })));
    await assertFails(createBatch(as('mallory'), 'N8', mine({ name: '' })));
    await assertFails(createBatch(as('mallory'), 'N9', mine({ personal: true })));
    await assertFails(createBatch(as('mallory'), 'personal_mallory', mine()));
    await assertFails(createBatch(anon(), 'N10', mine()));
  });

  it('only the owner edits settings, never membership or the counter', async () => {
    await assertSucceeds(
      updateDoc(doc(as('alice'), 'projects/P'), { name: 'House', lastModifiedBy: 'alice' }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P'), { name: 'House', lastModifiedBy: 'bob' }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P'), {
        memberIds: ['alice', 'mallory'],
        lastModifiedBy: 'alice',
      }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P'), { nextNumber: 1, lastModifiedBy: 'alice' }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P'), { ownerId: 'bob', lastModifiedBy: 'alice' }),
    );
    await assertFails(
      updateDoc(doc(as('bob'), 'projects/P'), { name: 'Mine', lastModifiedBy: 'bob' }),
    );
    await assertFails(deleteDoc(doc(as('alice'), 'projects/P')));
  });
});

describe('members', () => {
  const member = (role: string, via: string, by: string) => ({
    role,
    state: 'active',
    addedBy: by,
    addedAt: serverTimestamp(),
    via,
  });

  it('project members can read the member list', async () => {
    await assertSucceeds(getDoc(doc(as('vera'), 'projects/P/members/bob')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/members/bob')));
  });

  // Invites, roles, leave and remove (M2): see firestore.m2.rules.test.ts.

  it('outsiders cannot add themselves to an existing project', async () => {
    await assertFails(
      setDoc(
        doc(as('mallory'), 'projects/P/members/mallory'),
        member('owner', 'creator', 'mallory'),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('mallory'), 'projects/P/members/mallory'),
        member('member', 'assignment', 'mallory'),
      ),
    );
  });
});

describe('tasks', () => {
  it('members and viewers read; outsiders do not; assignees do', async () => {
    await assertSucceeds(getDoc(doc(as('bob'), 'projects/P/tasks/T1')));
    await assertSucceeds(getDoc(doc(as('vera'), 'projects/P/tasks/T1')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/tasks/T1')));
    await assertSucceeds(getDoc(doc(as('carol'), 'projects/Q/tasks/T2')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/Q/tasks/T2')));
  });

  it('My Tasks collection-group queries need the responsible/assignee filter', async () => {
    await assertSucceeds(
      getDocs(
        query(
          collectionGroup(as('carol'), 'tasks'),
          where('responsibleIds', 'array-contains', 'carol'),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(
        query(collectionGroup(as('bob'), 'tasks'), where('assigneeIds', 'array-contains', 'bob')),
      ),
    );
    await assertFails(
      getDocs(
        query(
          collectionGroup(as('carol'), 'tasks'),
          where('responsibleIds', 'array-contains', 'bob'),
        ),
      ),
    );
    await assertFails(getDocs(collectionGroup(as('carol'), 'tasks')));
  });

  it('KD-86: only the server says when a next task is made, and that dates are off', async () => {
    const task = doc(as('alice'), 'projects/P/tasks/T1');
    const stamp = { lastModifiedBy: 'alice', updatedAt: serverTimestamp() };
    for (const f of ['nextRepeatAt', 'nextRepeatFrom', 'dueBeforeRepeat'])
      await assertFails(updateDoc(task, { [f]: serverTimestamp(), ...stamp }));
    const repeat = (on: string) => ({
      freq: 'daily',
      interval: 1,
      byWeekday: [],
      monthMode: 'day',
      ends: { type: 'never', on: null, count: null },
      basis: 'due',
      tz: 'Asia/Kolkata',
      anchor: { day: 7, month: 12, week: 1, weekday: 'mon', time: null, on },
      seriesId: 'T1',
      index: 0,
      nextTaskId: null,
      lastOne: false,
      previousTaskId: null,
      previousShortId: null,
    });
    // A repeat without a due date, with the day it counts from.
    await assertSucceeds(
      updateDoc(task, { dueAt: null, recurrence: repeat('2026-12-07'), ...stamp }),
    );
    const settings = doc(as('alice'), '_settings/repeats');
    await assertFails(getDoc(settings));
    await assertFails(setDoc(settings, { noDueDate: false }));
  });

  it('KD-91: one query finds what waits for my approval, and only for me', async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore() as unknown as Firestore;
      await updateDoc(doc(db, 'projects/P/tasks/T1'), { waitingFor: 'bob' });
    });
    const waitingFor = (reader: string, pid: string) =>
      getDocs(query(collectionGroup(as(reader), 'tasks'), where('waitingFor', '==', pid)));
    expect((await assertSucceeds(waitingFor('bob', 'bob'))).size).toBe(1);
    expect((await assertSucceeds(waitingFor('mallory', 'mallory'))).size).toBe(0);
    await assertFails(waitingFor('mallory', 'bob'));
    // Nobody writes it: the Function keeps it.
    for (const waiting of ['alice', null])
      await assertFails(
        updateDoc(doc(as('alice'), 'projects/P/tasks/T1'), {
          waitingFor: waiting,
          lastModifiedBy: 'alice',
          updatedAt: serverTimestamp(),
        }),
      );
    await assertSucceeds(
      updateDoc(doc(as('alice'), 'projects/P/tasks/T1'), {
        title: 'Still editable',
        lastModifiedBy: 'alice',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('owner and member create; viewer and outsiders cannot', async () => {
    await assertSucceeds(setDoc(doc(as('bob'), 'projects/P/tasks/N1'), task()));
    await assertSucceeds(
      setDoc(
        doc(as('alice'), 'projects/P/tasks/N2'),
        task({ creatorId: 'alice', lastModifiedBy: 'alice', priority: 'urgent' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('vera'), 'projects/P/tasks/N3'),
        task({ creatorId: 'vera', lastModifiedBy: 'vera' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('mallory'), 'projects/P/tasks/N4'),
        task({ creatorId: 'mallory', lastModifiedBy: 'mallory' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('carol'), 'projects/Q/tasks/N5'),
        task({ creatorId: 'carol', lastModifiedBy: 'carol' }),
      ),
    );
  });

  it('create enforces actor stamp, creator, no number and field shapes', async () => {
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/tasks/N6'), task({ lastModifiedBy: 'alice' })),
    );
    await assertFails(setDoc(doc(as('bob'), 'projects/P/tasks/N7'), task({ creatorId: 'alice' })));
    await assertFails(setDoc(doc(as('bob'), 'projects/P/tasks/N8'), task({ number: 3 })));
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/tasks/N9'), task({ priority: 'critical' })),
    );
    await assertFails(setDoc(doc(as('bob'), 'projects/P/tasks/N10'), task({ title: '' })));
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/tasks/N11'), task({ statusCategory: 'blocked' })),
    );
    await assertFails(
      setDoc(
        doc(as('bob'), 'projects/P/tasks/N12'),
        task({ completion: { mode: 'most', doneBy: {} } }),
      ),
    );
    await assertFails(setDoc(doc(as('bob'), 'projects/P/tasks/N13'), task({ dueHasTime: 'yes' })));
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/tasks/N14'), task({ deletedAt: new Date() })),
    );
  });

  it('members update with their own stamp; number/creator/kind are locked', async () => {
    const t = (db: Firestore) => doc(db, 'projects/P/tasks/T1');
    await assertSucceeds(updateDoc(t(as('bob')), { title: 'Buy oat milk', lastModifiedBy: 'bob' }));
    await assertSucceeds(
      updateDoc(t(as('alice')), {
        columnId: 'done',
        statusCategory: 'done',
        lastModifiedBy: 'alice',
      }),
    );
    await assertFails(updateDoc(t(as('bob')), { title: 'x', lastModifiedBy: 'alice' }));
    await assertFails(updateDoc(t(as('bob')), { title: 'x' }));
    await assertFails(updateDoc(t(as('bob')), { number: 9, lastModifiedBy: 'bob' }));
    await assertFails(updateDoc(t(as('bob')), { creatorId: 'alice', lastModifiedBy: 'bob' }));
    await assertFails(updateDoc(t(as('bob')), { kind: 'mirror', lastModifiedBy: 'bob' }));
    await assertFails(updateDoc(t(as('vera')), { title: 'x', lastModifiedBy: 'vera' }));
    await assertFails(updateDoc(t(as('mallory')), { title: 'x', lastModifiedBy: 'mallory' }));
  });

  it('assignees outside the project get task-only updates', async () => {
    const t2 = (db: Firestore) => doc(db, 'projects/Q/tasks/T2');
    await assertSucceeds(
      updateDoc(t2(as('carol')), {
        columnId: 'doing',
        statusCategory: 'in_progress',
        order: 'a1',
        lastModifiedBy: 'carol',
      }),
    );
    await assertSucceeds(
      updateDoc(t2(as('carol')), {
        'completion.doneBy.carol': serverTimestamp(),
        lastModifiedBy: 'carol',
      }),
    );
    await assertSucceeds(
      updateDoc(t2(as('carol')), {
        checklist: [{ id: 'a', text: 'Call shop', done: true }],
        lastModifiedBy: 'carol',
      }),
    );
    // KD-77: also the title; every other field: firestore.inherited.rules.test.ts.
    await assertSucceeds(updateDoc(t2(as('carol')), { title: 'New', lastModifiedBy: 'carol' }));
    // Not allowed: people without responsibleIds, other people's completion, mode, spoofing.
    await assertFails(
      updateDoc(t2(as('carol')), { assigneeIds: ['carol'], lastModifiedBy: 'carol' }),
    );
    await assertFails(
      updateDoc(t2(as('carol')), { 'completion.doneBy.dina': null, lastModifiedBy: 'carol' }),
    );
    await assertFails(
      updateDoc(t2(as('carol')), {
        'completion.doneBy.zed': serverTimestamp(),
        lastModifiedBy: 'carol',
      }),
    );
    await assertFails(
      updateDoc(t2(as('carol')), { 'completion.mode': 'any', lastModifiedBy: 'carol' }),
    );
    await assertFails(
      updateDoc(t2(as('carol')), { deletedAt: new Date(0), lastModifiedBy: 'carol' }),
    );
    await assertFails(
      updateDoc(t2(as('carol')), {
        columnId: 'done',
        statusCategory: 'done',
        lastModifiedBy: 'zed',
      }),
    );
    await assertFails(
      updateDoc(t2(as('mallory')), {
        columnId: 'done',
        statusCategory: 'done',
        lastModifiedBy: 'mallory',
      }),
    );
    // The rest of the project stays closed.
    await assertFails(getDoc(doc(as('carol'), 'projects/Q')));
    await assertFails(getDoc(doc(as('carol'), 'projects/Q/members/zed')));
    await assertFails(getDocs(collection(as('carol'), 'projects/Q/tasks')));
  });

  it('soft delete is allowed, hard delete never', async () => {
    await assertSucceeds(
      updateDoc(doc(as('bob'), 'projects/P/tasks/T1'), {
        deletedAt: serverTimestamp(),
        lastModifiedBy: 'bob',
      }),
    );
    await assertFails(deleteDoc(doc(as('alice'), 'projects/P/tasks/T1')));
  });
});

describe('comments', () => {
  const c = (by: string, o: Record<string, unknown> = {}) => ({
    authorId: by,
    body: 'hello',
    lastModifiedBy: by,
    ...o,
  });

  it('readable like the parent task', async () => {
    await assertSucceeds(getDoc(doc(as('vera'), 'projects/P/tasks/T1/comments/c1')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/tasks/T1/comments/c1')));
  });

  it('owner/member create as themselves; viewers and spoofers cannot', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'projects/P/tasks/T1/comments/n1'), c('alice')));
    await assertFails(setDoc(doc(as('vera'), 'projects/P/tasks/T1/comments/n2'), c('vera')));
    await assertFails(setDoc(doc(as('bob'), 'projects/P/tasks/T1/comments/n3'), c('alice')));
    await assertFails(
      setDoc(
        doc(as('bob'), 'projects/P/tasks/T1/comments/n4'),
        c('bob', { lastModifiedBy: 'alice' }),
      ),
    );
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/tasks/T1/comments/n5'), c('bob', { body: '' })),
    );
    await assertFails(setDoc(doc(as('mallory'), 'projects/P/tasks/T1/comments/n6'), c('mallory')));
  });

  it('assignees outside the project comment on their task only', async () => {
    await assertSucceeds(getDocs(collection(as('carol'), 'projects/Q/tasks/T2/comments')));
    await assertSucceeds(setDoc(doc(as('carol'), 'projects/Q/tasks/T2/comments/n1'), c('carol')));
    await assertFails(setDoc(doc(as('carol'), 'projects/P/tasks/T1/comments/n2'), c('carol')));
    await assertFails(setDoc(doc(as('mallory'), 'projects/Q/tasks/T2/comments/n3'), c('mallory')));
  });

  // Edit, delete, threads and reactions (M2): see firestore.m2.rules.test.ts.
});

describe('audit (History)', () => {
  it('readable like the parent task, never client-writable', async () => {
    await assertSucceeds(getDoc(doc(as('vera'), 'projects/P/tasks/T1/audit/e1')));
    await assertSucceeds(getDocs(collection(as('bob'), 'projects/P/tasks/T1/audit')));
    await assertSucceeds(getDoc(doc(as('carol'), 'projects/Q/tasks/T2/audit/e1')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/tasks/T1/audit/e1')));
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/tasks/T1/audit/e2'), {
        type: 'field_changed',
        actorId: 'alice',
      }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P/tasks/T1/audit/e1'), { actorId: 'bob' }),
    );
    await assertFails(deleteDoc(doc(as('alice'), 'projects/P/tasks/T1/audit/e1')));
  });
});

// ---------------------------------------------------------------- M1

describe('M1 projects', () => {
  function create(db: Firestore, id: string, data: Record<string, unknown>, role = 'owner') {
    const b = writeBatch(db);
    b.set(doc(db, `projects/${id}`), data);
    b.set(doc(db, `projects/${id}/members/mallory`), {
      role,
      state: 'active',
      addedBy: 'mallory',
      addedAt: serverTimestamp(),
      via: 'creator',
    });
    return b.commit();
  }
  const built = (o: Record<string, unknown> = {}) => {
    const { project: p } = buildNewProject(
      { name: 'Trip', key: 'TRIP', ownerId: 'mallory' },
      serverTimestamp(),
    );
    return { ...p, ...o };
  };

  it('the shared builder output is accepted in one batch with the owner member doc', async () => {
    const db = as('mallory');
    const { project: p, ownerMember } = buildNewProject(
      { name: 'Trip', key: 'TRIP', ownerId: 'mallory' },
      serverTimestamp(),
    );
    const b = writeBatch(db);
    b.set(doc(db, 'projects/M1'), p);
    b.set(doc(db, 'projects/M1/members/mallory'), ownerMember);
    await assertSucceeds(b.commit());
  });

  it('create rejects a non-owner member doc, bad keys, server fields and extra fields', async () => {
    await assertFails(create(as('mallory'), 'M2', built(), 'member'));
    await assertFails(create(as('mallory'), 'M3', built({ key: 'TOOLONG' })));
    await assertFails(create(as('mallory'), 'M4', built({ key: 'T' })));
    await assertFails(create(as('mallory'), 'M5', built({ columnMoves: { a: 'b' } })));
    await assertFails(create(as('mallory'), 'M6', built({ deletedColumns: {} })));
    await assertFails(create(as('mallory'), 'M7', built({ hacker: true })));
  });

  it('owner edits statuses, tags, archive and columnMoves; never server records', async () => {
    const p = (db: Firestore) => doc(db, 'projects/P');
    const cols = defaultColumns().filter((c) => c.id !== 'doing');
    await assertSucceeds(
      updateDoc(p(as('alice')), {
        columns: cols,
        columnMoves: { doing: 'todo' },
        lastModifiedBy: 'alice',
      }),
    );
    await assertSucceeds(
      updateDoc(p(as('alice')), {
        'tags.t1': { name: 'Red', color: 'red' },
        lastModifiedBy: 'alice',
      }),
    );
    await assertSucceeds(updateDoc(p(as('alice')), { archived: true, lastModifiedBy: 'alice' }));
    await assertFails(
      updateDoc(p(as('alice')), { 'deletedColumns.x': { name: 'X' }, lastModifiedBy: 'alice' }),
    );
    await assertFails(updateDoc(p(as('alice')), { deletedTags: {}, lastModifiedBy: 'alice' }));
    await assertFails(updateDoc(p(as('alice')), { columns: [], lastModifiedBy: 'alice' }));
    await assertFails(updateDoc(p(as('alice')), { columnMoves: 'x', lastModifiedBy: 'alice' }));
    await assertFails(updateDoc(p(as('bob')), { columns: cols, lastModifiedBy: 'bob' }));
    await assertFails(
      updateDoc(p(as('bob')), { 'tags.t2': { name: 'X', color: 'x' }, lastModifiedBy: 'bob' }),
    );
    await assertFails(updateDoc(p(as('bob')), { archived: true, lastModifiedBy: 'bob' }));
  });
});

describe('M1 tasks', () => {
  const built = (o: Record<string, unknown> = {}) => ({
    ...buildNewTask(
      {
        project: { columns: defaultColumns() },
        title: 'Plan',
        columnId: 'todo',
        order: 'a5',
        creatorId: 'bob',
      },
      serverTimestamp(),
    ),
    ...o,
  });
  const T = (db: Firestore, id = 'T1') => doc(db, `projects/P/tasks/${id}`);

  it('the shared builder output is accepted; subtasks need a parent in the project', async () => {
    await assertSucceeds(setDoc(T(as('bob'), 'B1'), built()));
    await assertSucceeds(
      setDoc(T(as('bob'), 'S1'), built({ parentId: 'T1', ancestorIds: ['T1'] })),
    );
    await assertFails(
      setDoc(T(as('bob'), 'S2'), built({ parentId: 'nope', ancestorIds: ['nope'] })),
    );
    await assertFails(setDoc(T(as('bob'), 'S3'), built({ parentId: 'S3' })));
    await assertFails(setDoc(T(as('bob'), 'S4'), built({ parentId: 5 })));
  });

  it('create rejects server-only and unknown fields', async () => {
    await assertFails(setDoc(T(as('bob'), 'X1'), built({ deletedWith: 'T1' })));
    await assertFails(setDoc(T(as('bob'), 'X2'), built({ serverNote: null })));
    await assertFails(setDoc(T(as('bob'), 'X3'), built({ openBlockerCount: 0 })));
    await assertFails(setDoc(T(as('bob'), 'X4'), built({ hacker: 1 })));
    await assertFails(setDoc(T(as('bob'), 'X5'), built({ title: 'x'.repeat(501) })));
    await assertFails(
      setDoc(T(as('bob'), 'X6'), built({ checklist: Array.from({ length: 201 }, () => ({})) })),
    );
  });

  it('no task writes in an archived project', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'projects/P'), { archived: true });
    });
    await assertFails(setDoc(T(as('bob'), 'A1'), built()));
    await assertFails(updateDoc(T(as('bob')), { title: 'x', lastModifiedBy: 'bob' }));
    await assertSucceeds(getDoc(T(as('bob'))));
  });

  it('board, archived, deleted and subtask queries are allowed for members', async () => {
    const tasks = (db: Firestore) => collection(db, 'projects/P/tasks');
    await assertSucceeds(
      getDocs(
        query(
          tasks(as('vera')),
          where('archived', '==', false),
          where('deletedAt', '==', null),
          orderBy('columnId'),
          orderBy('order'),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(query(tasks(as('bob')), where('archived', '==', true), orderBy('updatedAt', 'desc'))),
    );
    await assertSucceeds(
      getDocs(
        query(tasks(as('bob')), where('deletedAt', '!=', null), orderBy('deletedAt', 'desc')),
      ),
    );
    await assertSucceeds(getDocs(query(tasks(as('bob')), where('parentId', '==', 'T1'))));
    await assertFails(getDocs(query(tasks(as('mallory')), where('archived', '==', false))));
  });

  it('My Tasks queries with the M1 filters are allowed', async () => {
    await assertSucceeds(
      getDocs(
        query(
          collectionGroup(as('carol'), 'tasks'),
          where('responsibleIds', 'array-contains', 'carol'),
          where('archived', '==', false),
          where('deletedAt', '==', null),
          where('statusCategory', 'in', ['open', 'in_progress']),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(
        query(
          collectionGroup(as('bob'), 'tasks'),
          where('responsibleIds', 'array-contains', 'bob'),
          where('archived', '==', false),
          where('deletedAt', '==', null),
          where('statusCategory', '==', 'done'),
          orderBy('updatedAt', 'desc'),
        ),
      ),
    );
  });

  it('soft delete uses server time; deleted tasks are frozen; only Owners and Members restore', async () => {
    await assertFails(updateDoc(T(as('bob')), { deletedAt: new Date(), lastModifiedBy: 'bob' }));
    await assertSucceeds(
      updateDoc(T(as('bob')), { deletedAt: serverTimestamp(), lastModifiedBy: 'bob' }),
    );
    await assertFails(updateDoc(T(as('bob')), { title: 'x', lastModifiedBy: 'bob' }));
    for (const pid of ['vera', 'carol', 'mallory'])
      await assertFails(updateDoc(T(as(pid)), { deletedAt: null, lastModifiedBy: pid }));
    await assertFails(
      updateDoc(T(as('alice')), { deletedAt: null, title: 'x', lastModifiedBy: 'alice' }),
    );
    await assertFails(
      updateDoc(T(as('alice')), { deletedAt: null, deletedWith: 'x', lastModifiedBy: 'alice' }),
    );
    await assertFails(updateDoc(T(as('alice')), { deletedAt: null, lastModifiedBy: 'bob' }));
    await assertSucceeds(
      updateDoc(T(as('alice')), { deletedAt: null, deletedWith: null, lastModifiedBy: 'alice' }),
    );
    // KD-48: a Member too.
    await assertSucceeds(
      updateDoc(T(as('bob')), { deletedAt: serverTimestamp(), lastModifiedBy: 'bob' }),
    );
    await assertSucceeds(
      updateDoc(T(as('bob')), { deletedAt: null, deletedWith: null, lastModifiedBy: 'bob' }),
    );
  });

  it('archived tasks are read-only until unarchived, but can be deleted', async () => {
    await assertSucceeds(updateDoc(T(as('bob')), { archived: true, lastModifiedBy: 'bob' }));
    await assertFails(updateDoc(T(as('bob')), { title: 'x', lastModifiedBy: 'bob' }));
    await assertFails(
      updateDoc(doc(as('bob'), 'projects/P/tasks/T1'), {
        'completion.doneBy.bob': serverTimestamp(),
        lastModifiedBy: 'bob',
      }),
    );
    await assertSucceeds(updateDoc(T(as('bob')), { archived: false, lastModifiedBy: 'bob' }));
    await assertSucceeds(updateDoc(T(as('bob')), { archived: true, lastModifiedBy: 'bob' }));
    await assertSucceeds(
      updateDoc(T(as('bob')), { deletedAt: serverTimestamp(), lastModifiedBy: 'bob' }),
    );
  });

  it('server-only fields stay locked; reparenting needs an existing parent', async () => {
    await assertFails(updateDoc(T(as('bob')), { deletedWith: 'x', lastModifiedBy: 'bob' }));
    await assertFails(updateDoc(T(as('bob')), { serverNote: null, lastModifiedBy: 'bob' }));
    await assertFails(updateDoc(T(as('bob')), { openBlockerCount: 3, lastModifiedBy: 'bob' }));
    await assertSucceeds(setDoc(T(as('bob'), 'B2'), built()));
    await assertSucceeds(
      updateDoc(T(as('bob')), { parentId: 'B2', ancestorIds: ['B2'], lastModifiedBy: 'bob' }),
    );
    await assertFails(updateDoc(T(as('bob')), { parentId: 'ghost', lastModifiedBy: 'bob' }));
    await assertFails(updateDoc(T(as('bob')), { parentId: 'T1', lastModifiedBy: 'bob' }));
    await assertSucceeds(
      updateDoc(T(as('bob')), { parentId: null, ancestorIds: [], lastModifiedBy: 'bob' }),
    );
  });

  it('contract payloads for checklist, move and edits are accepted', async () => {
    const t = {
      statusCategory: 'open' as const,
      completion: { mode: 'any' as const, doneBy: {} },
      assigneeIds: ['bob'],
    };
    const ts = serverTimestamp();
    await assertSucceeds(
      updateDoc(
        T(as('bob')),
        addChecklistItem({}, { id: 'i1', text: 'Milk' }, 'bob', undefined, ts),
      ),
    );
    await assertSucceeds(
      updateDoc(
        T(as('bob')),
        moveTask(
          {
            project: { columns: defaultColumns() },
            task: t,
            columnId: 'done',
            order: 'b0',
            actorId: 'bob',
          },
          ts,
        ),
      ),
    );
    await assertSucceeds(
      updateDoc(
        T(as('alice')),
        editTask('alice', { title: 'New', priority: 'high', dueAt: null }, ts),
      ),
    );
    await assertSucceeds(updateDoc(T(as('alice')), setTaskArchived('alice', true, ts)));
    await assertSucceeds(updateDoc(T(as('alice')), setTaskArchived('alice', false, ts)));
    await assertSucceeds(updateDoc(T(as('alice')), softDeleteTask('alice', ts)));
    await assertSucceeds(updateDoc(T(as('alice')), restoreTask('alice', ts)));
  });

  it('assignees cannot touch deleted tasks', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'projects/Q/tasks/T2'), { deletedAt: new Date() });
    });
    await assertFails(
      updateDoc(doc(as('carol'), 'projects/Q/tasks/T2'), {
        columnId: 'doing',
        statusCategory: 'in_progress',
        lastModifiedBy: 'carol',
      }),
    );
  });
});

describe('M1 pins', () => {
  const pin = (db: Firestore, id: string) => doc(db, `people/alice/pins/${id}`);
  it('owner writes valid project and task pins', async () => {
    await assertSucceeds(
      setDoc(
        pin(as('alice'), pinId('project', 'P')),
        buildPin({ kind: 'project', projectId: 'P', order: 'a0' }),
      ),
    );
    await assertSucceeds(
      setDoc(
        pin(as('alice'), pinId('task', 'P', 'T1')),
        buildPin({ kind: 'task', projectId: 'P', taskId: 'T1', order: 'a1' }),
      ),
    );
    await assertSucceeds(updateDoc(pin(as('alice'), 'p_P'), { order: 'a2' }));
    await assertSucceeds(getDocs(collection(as('alice'), 'people/alice/pins')));
    await assertSucceeds(deleteDoc(pin(as('alice'), 'p_P')));
  });
  it('rejects invalid pins and other people', async () => {
    const ok = { kind: 'project', projectId: 'P', taskId: null, order: 'a0' };
    await assertFails(setDoc(pin(as('alice'), 'x1'), { ...ok, kind: 'tag' }));
    await assertFails(setDoc(pin(as('alice'), 'x2'), { ...ok, kind: 'task' }));
    await assertFails(setDoc(pin(as('alice'), 'x3'), { ...ok, taskId: 'T1' }));
    await assertFails(setDoc(pin(as('alice'), 'x4'), { ...ok, extra: 1 }));
    await assertFails(setDoc(pin(as('alice'), 'x5'), { kind: 'project', projectId: 'P' }));
    await assertFails(setDoc(pin(as('alice'), 'x6'), { ...ok, order: '' }));
    await assertFails(setDoc(pin(as('bob'), 'x7'), ok));
    await assertFails(getDocs(collection(as('bob'), 'people/alice/pins')));
  });
});
