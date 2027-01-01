/**
 * KD-103: in a project with "Own tasks only". That gives the project card and nothing else: what these
 * people read and write is decided by their tasks, as for anyone outside the project (KD-77).
 *
 * P: alice owner, bob member, vera viewer. Own tasks only: carol with task T (and its subtask S), and
 * dora without a task. erin was removed and still has task E. mallory is a stranger.
 */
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
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildMember,
  buildNewComment,
  buildNewTask,
  defaultColumns,
  editTask,
  replaceServerTime,
  setAssignees,
} from '@karyavali/shared';

let env: RulesTestEnvironment;
const columns = defaultColumns();
const ts = serverTimestamp();
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:28080').split(':');
const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

const task = (o: Record<string, unknown> = {}) => ({
  kind: 'task',
  title: 'Task',
  description: '',
  columnId: 'todo',
  statusCategory: 'open',
  order: 'a0',
  priority: null,
  tagIds: [],
  assigneeIds: [] as string[],
  responsibleIds: ['bob'],
  completion: { mode: 'any', doneBy: {} },
  creatorId: 'bob',
  archived: false,
  deletedAt: null,
  parentId: null as string | null,
  ancestorIds: [] as string[],
  checklist: [],
  lastModifiedBy: 'bob',
  ...o,
});
const T = task({ assigneeIds: ['carol'], responsibleIds: ['carol'] });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-karyavali',
    firestore: {
      host: host as string,
      port: Number(port),
      rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'),
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore() as unknown as Firestore;
    const batch = writeBatch(db);
    const set = (path: string, data: object) => batch.set(doc(db, path), data);
    const memberIds = ['alice', 'bob', 'vera'];
    for (const p of [...memberIds, 'carol', 'dora', 'erin', 'mallory'])
      set(`peoplePublic/${p}`, { state: 'active', displayName: p });
    set('projects/P', {
      name: 'P',
      key: 'HOME',
      ownerId: 'alice',
      memberIds,
      columns,
      tags: {},
      archived: false,
    });
    memberIds.forEach((pid, i) =>
      set(`projects/P/members/${pid}`, {
        role: ['owner', 'member', 'viewer'][i],
        state: 'active',
        addedBy: 'alice',
        via: 'invite',
      }),
    );
    set('projectCards/P', {
      name: 'P',
      memberIds,
      taskAccessIds: ['carol', 'erin'],
      taskPeopleIds: ['carol', 'dora'],
      accessIds: [...memberIds, 'carol', 'dora', 'erin'],
    });
    for (const [personId, state] of [
      ['carol', 'in'],
      ['dora', 'in'],
      ['erin', 'out'],
    ])
      set(`projects/P/taskPeople/${personId}`, { personId, state, by: 'alice', taskId: 'T' });
    set('projects/P/audit/e1', { type: 'task_person_added', meta: { personId: 'carol' } });
    set('projects/P/rules/r1', { name: 'Rule', enabled: true });
    set('projects/P/rules/r1/runs/x', { ok: true });
    const tasks = {
      T,
      S: task({ parentId: 'T', ancestorIds: ['T'], inheritedIds: ['carol'] }),
      E: task({ assigneeIds: ['erin'], responsibleIds: ['erin'] }),
      O: task(),
    };
    for (const [id, data] of Object.entries(tasks)) {
      const path = `projects/P/tasks/${id}`;
      set(path, data);
      set(`${path}/comments/c1`, { authorId: 'bob', body: 'Hi', deletedAt: null, reactions: {} });
      set(`${path}/audit/e1`, { type: 'task_created' });
      set(`${path}/attachments/a1`, { uploaderId: 'bob', deletedAt: null });
      set(`${path}/links/P__x`, { type: 'relates_to', deletedAt: null });
      set(`${path}/timeLogs/l1`, { personId: 'bob', minutes: 5, deletedAt: null });
    }
    await batch.commit();
  });
});

const PARTS = ['', '/comments/c1', '/audit/e1', '/attachments/a1', '/links/P__x', '/timeLogs/l1'];
const OWN = ['carol', 'dora'];

describe('what they read', () => {
  it('the project card, also without a task; a stranger does not', async () => {
    for (const p of ['alice', 'bob', 'vera', 'carol', 'dora', 'erin']) {
      await assertSucceeds(getDoc(doc(as(p), 'projectCards/P')));
      const mine = query(
        collection(as(p), 'projectCards'),
        where('accessIds', 'array-contains', p),
      );
      expect((await assertSucceeds(getDocs(mine))).size).toBe(1);
    }
    await assertFails(getDoc(doc(as('mallory'), 'projectCards/P')));
  });

  it('their own task and its subtasks with everything on them, and no other task', async () => {
    for (const part of PARTS) {
      for (const id of ['T', 'S'])
        await assertSucceeds(getDoc(doc(as('carol'), `projects/P/tasks/${id}${part}`)));
      for (const id of ['O', 'E'])
        await assertFails(getDoc(doc(as('carol'), `projects/P/tasks/${id}${part}`)));
      for (const id of ['T', 'S', 'O', 'E'])
        await assertFails(getDoc(doc(as('dora'), `projects/P/tasks/${id}${part}`)));
      // Removed without "unassign": the task is still theirs, and only that.
      await assertSucceeds(getDoc(doc(as('erin'), `projects/P/tasks/E${part}`)));
      await assertFails(getDoc(doc(as('erin'), `projects/P/tasks/T${part}`)));
    }
  });

  it('not the project, its people, History, rules, or a list of its tasks', async () => {
    for (const p of [...OWN, 'erin']) {
      const db = as(p);
      for (const path of [
        'projects/P',
        'projects/P/members/alice',
        `projects/P/members/${p}`,
        'projects/P/audit/e1',
        'projects/P/rules/r1',
        'projects/P/rules/r1/runs/x',
      ])
        await assertFails(getDoc(doc(db, path)));
      for (const path of ['members', 'audit', 'rules', 'tasks', 'taskPeople'])
        await assertFails(getDocs(collection(db, `projects/P/${path}`)));
      await assertFails(
        getDocs(query(collection(db, 'projects/P/tasks'), where('deletedAt', '==', null))),
      );
    }
  });

  it('nobody reads `taskPeople`, by path or by query, not even about themselves', async () => {
    for (const p of ['alice', 'bob', 'vera', 'carol', 'dora', 'erin', 'mallory']) {
      await assertFails(getDoc(doc(as(p), 'projects/P/taskPeople/carol')));
      await assertFails(getDoc(doc(as(p), `projects/P/taskPeople/${p}`)));
      await assertFails(
        getDocs(query(collectionGroup(as(p), 'taskPeople'), where('personId', '==', p))),
      );
    }
  });
});

const newTask = (creatorId: string) =>
  buildNewTask<unknown>(
    { project: { columns }, title: 'New', columnId: 'todo', order: 'a1', creatorId },
    ts,
  ) as object;

const member = (personId: string) =>
  replaceServerTime(
    buildMember({
      personId,
      personState: 'active',
      role: 'member',
      addedBy: 'alice',
      via: 'invite',
    }),
    ts,
  );

describe('what they write', () => {
  it('nobody writes `taskPeople` or the card: only Functions do', async () => {
    for (const p of ['alice', 'bob', 'carol', 'erin', 'mallory']) {
      const db = as(p);
      await assertFails(
        setDoc(doc(db, `projects/P/taskPeople/${p}`), { personId: p, state: 'in' }),
      );
      await assertFails(updateDoc(doc(db, 'projects/P/taskPeople/erin'), { state: 'in' }));
      await assertFails(deleteDoc(doc(db, 'projects/P/taskPeople/carol')));
      await assertFails(updateDoc(doc(db, 'projectCards/P'), { taskPeopleIds: [p] }));
    }
  });

  it('the project, a new task, or a task that is not theirs: refused', async () => {
    // The same task by a Member, so that a refusal below is about the person.
    await assertSucceeds(setDoc(doc(as('bob'), 'projects/P/tasks/control'), newTask('bob')));
    for (const p of OWN) {
      const db = as(p);
      await assertFails(
        updateDoc(doc(db, 'projects/P'), { name: 'X', lastModifiedBy: p, updatedAt: ts }),
      );
      await assertFails(
        updateDoc(doc(db, 'projects/P'), { memberIds: ['alice', 'bob', 'vera', p] }),
      );
      await assertFails(setDoc(doc(db, `projects/P/members/${p}`), { ...member(p), addedBy: p }));
      await assertFails(setDoc(doc(db, 'projects/P/tasks/new'), newTask(p)));
      await assertFails(
        updateDoc(
          doc(db, 'projects/P/tasks/O'),
          replaceServerTime(editTask(p, { title: 'X' }), ts),
        ),
      );
      await assertFails(
        setDoc(
          doc(db, 'projects/P/tasks/O/comments/new'),
          replaceServerTime(buildNewComment({ authorId: p, body: 'Hi' }, ts), ts),
        ),
      );
    }
  });

  it('their own task: edit, comment and assign, as before', async () => {
    const own = doc(as('carol'), 'projects/P/tasks/T');
    await assertSucceeds(
      updateDoc(own, replaceServerTime(editTask('carol', { title: 'Mine' }), ts)),
    );
    await assertSucceeds(
      setDoc(
        doc(as('carol'), 'projects/P/tasks/T/comments/new'),
        replaceServerTime(buildNewComment({ authorId: 'carol', body: 'Hi' }, ts), ts),
      ),
    );
    await assertSucceeds(
      updateDoc(own, setAssignees<unknown>(T, ['carol', 'dora'], 'carol', ts) as never),
    );
    // And dora reads it from then on.
    await assertSucceeds(getDoc(doc(as('dora'), 'projects/P/tasks/T')));
  });

  it("the Owner can't name them as default assignee or approver, and can make them a Member", async () => {
    const stamp = { lastModifiedBy: 'alice', updatedAt: ts };
    for (const p of OWN) {
      await assertFails(
        updateDoc(doc(as('alice'), 'projects/P'), { defaultAssignee: p, ...stamp }),
      );
      await assertFails(updateDoc(doc(as('alice'), 'projects/P'), { approver: p, ...stamp }));
      await assertSucceeds(setDoc(doc(as('alice'), `projects/P/members/${p}`), member(p)));
    }
  });
});
