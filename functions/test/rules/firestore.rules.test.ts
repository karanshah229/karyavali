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
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { defaultColumns } from '@karyavali/shared';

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

  it('user-owned subcollections are owner-only', async () => {
    for (const sub of ['devices', 'inbox', 'prefs', 'savedFilters', 'pins', 'groups']) {
      await assertSucceeds(setDoc(doc(as('alice'), `people/alice/${sub}/x`), { a: 1 }));
      await assertSucceeds(getDoc(doc(as('alice'), `people/alice/${sub}/x`)));
      await assertFails(getDoc(doc(as('bob'), `people/alice/${sub}/x`)));
      await assertFails(setDoc(doc(as('bob'), `people/alice/${sub}/y`), { a: 1 }));
    }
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

  it('owner invites; members add by assignment only; viewers cannot add', async () => {
    await assertSucceeds(
      setDoc(doc(as('alice'), 'projects/P/members/dan'), member('viewer', 'invite', 'alice')),
    );
    await assertSucceeds(
      setDoc(doc(as('bob'), 'projects/P/members/erin'), {
        ...member('member', 'assignment', 'bob'),
        state: 'pending',
      }),
    );
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/members/fay'), member('member', 'invite', 'bob')),
    );
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/members/fay'), member('viewer', 'assignment', 'bob')),
    );
    await assertFails(
      setDoc(doc(as('vera'), 'projects/P/members/fay'), member('member', 'assignment', 'vera')),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/members/gus'), member('owner', 'invite', 'alice')),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/members/hal'), member('member', 'invite', 'bob')),
    );
  });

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

  it('owner changes roles of others, not to owner', async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'projects/P/members/bob'), { role: 'viewer' }));
    await assertFails(updateDoc(doc(as('alice'), 'projects/P/members/vera'), { role: 'owner' }));
    await assertFails(updateDoc(doc(as('alice'), 'projects/P/members/vera'), { state: 'pending' }));
    await assertFails(updateDoc(doc(as('bob'), 'projects/P/members/vera'), { role: 'member' }));
    await assertFails(updateDoc(doc(as('bob'), 'projects/P/members/bob'), { role: 'owner' }));
  });

  it('members leave; the owner removes others but cannot leave', async () => {
    await assertFails(deleteDoc(doc(as('bob'), 'projects/P/members/vera')));
    await assertSucceeds(deleteDoc(doc(as('vera'), 'projects/P/members/vera')));
    await assertFails(deleteDoc(doc(as('alice'), 'projects/P/members/alice')));
    await assertSucceeds(deleteDoc(doc(as('alice'), 'projects/P/members/bob')));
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
    await assertFails(
      updateDoc(doc(as('carol'), 'projects/Q/tasks/T2'), { title: 'x', lastModifiedBy: 'carol' }),
    );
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
    // Not allowed: other fields, other people's completion, mode, reassigning, deleting, spoofing.
    await assertFails(updateDoc(t2(as('carol')), { title: 'Mine now', lastModifiedBy: 'carol' }));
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
    await assertFails(updateDoc(t2(as('carol')), { checklist: [], lastModifiedBy: 'carol' }));
    await assertFails(
      updateDoc(t2(as('carol')), { deletedAt: serverTimestamp(), lastModifiedBy: 'carol' }),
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

  it('authors edit and soft-delete their own; nobody hard-deletes', async () => {
    const ref = (db: Firestore) => doc(db, 'projects/P/tasks/T1/comments/c1');
    await assertSucceeds(updateDoc(ref(as('bob')), { body: 'hi!', lastModifiedBy: 'bob' }));
    await assertFails(
      updateDoc(ref(as('alice')), { body: 'edited by owner', lastModifiedBy: 'alice' }),
    );
    await assertFails(updateDoc(ref(as('bob')), { authorId: 'alice', lastModifiedBy: 'bob' }));
    await assertSucceeds(
      updateDoc(ref(as('bob')), { deletedAt: serverTimestamp(), lastModifiedBy: 'bob' }),
    );
    await assertFails(deleteDoc(ref(as('bob'))));
  });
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
