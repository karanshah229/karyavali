/**
 * KD-77 end to end on the emulators: `inheritedIds` follows the assignees and the place of a task on
 * every level, and brings nothing else with it (Inbox, project cards); then the backfill.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultColumns, type MoveTaskResult } from '@karyavali/shared';
import { backfillInherited } from '../../src/tasks/inherited-backfill';
import { cleanup, clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let dave: TestUser;
const P = 'kd77';
const P2 = 'kd77b';

const ref = (id: string, projectId = P) => db.doc(`projects/${projectId}/tasks/${id}`);
const above = async (id: string, projectId = P) =>
  ((await ref(id, projectId).get()).get('inheritedIds') ?? []) as string[];
const sorted = (...users: TestUser[]) => users.map((u) => u.pid).sort();

function newTask(o: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Task',
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    // As the app writes it; the function would fill it in, at the same time as the first change.
    responsibleIds: [alice.pid],
    completion: { mode: 'any', doneBy: {} },
    creatorId: alice.pid,
    archived: false,
    deletedAt: null,
    parentId: null,
    ancestorIds: [],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
    ...o,
  };
}
/** The app's write: assignees, by the Owner. */
const assign = (id: string, ...users: TestUser[]) =>
  ref(id).update({
    assigneeIds: users.map((u) => u.pid),
    responsibleIds: users.length ? users.map((u) => u.pid) : [alice.pid],
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
  });
/** Until every task has exactly these people above it. */
const until = (want: Record<string, string[]>, label: string, projectId = P) =>
  waitFor(async () => {
    for (const [id, people] of Object.entries(want))
      if (JSON.stringify(await above(id, projectId)) !== JSON.stringify(people)) return false;
    return true;
  }, label);

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol, dave] = (await Promise.all(
    Array.from({ length: 4 }, () => signUp(nextPhone())),
  )) as [TestUser, TestUser, TestUser, TestUser];
  for (const id of [P, P2]) {
    await db.doc(`projects/${id}`).set({
      name: id,
      key: id === P ? 'ONE' : 'TWO',
      nextNumber: 1,
      ownerId: alice.pid,
      memberIds: [alice.pid],
      columns: defaultColumns(),
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: alice.pid,
    });
    await db.doc(`projects/${id}/members/${alice.pid}`).set({
      role: 'owner',
      state: 'active',
      addedBy: alice.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'creator',
    });
  }
  await ref('R').set(newTask());
  await ref('S').set(newTask({ parentId: 'R', ancestorIds: ['R'] }));
  await ref('G').set(newTask({ parentId: 'S', ancestorIds: ['R', 'S'] }));
  await ref('O').set(newTask());
});
afterAll(async () => {
  await cleanup();
});

describe('inheritedIds', () => {
  it('assigning a task reaches its subtasks at every level; an archived and a deleted one too', async () => {
    await ref('A').set(newTask({ parentId: 'S', ancestorIds: ['R', 'S'], archived: true }));
    await ref('D').set(newTask({ parentId: 'S', ancestorIds: ['R', 'S'], deletedAt: new Date() }));
    await assign('R', carol);
    const people = sorted(carol);
    await until({ S: people, G: people, A: people, D: people }, 'carol above all');
    expect(await above('R')).toEqual([]);
  });

  it('adds the people of each level', async () => {
    await assign('S', dave);
    await until({ S: sorted(carol), G: sorted(carol, dave) }, 'dave above G');
  });

  it('completes a new subtask that came without the list (app 0.7.0), or with an old one', async () => {
    await ref('N').set(newTask({ parentId: 'G', ancestorIds: ['R', 'S', 'G'] }));
    await ref('M').set(
      newTask({ parentId: 'S', ancestorIds: ['R', 'S'], inheritedIds: [bob.pid] }),
    );
    await until({ N: sorted(carol, dave), M: sorted(carol, dave) }, 'new subtasks');
  });

  it('follows a subtask to another parent and to the top, with what is below it', async () => {
    const at = { updatedAt: FieldValue.serverTimestamp(), lastModifiedBy: alice.pid };
    await ref('G').update({ parentId: 'O', ...at });
    await until({ G: [], N: [] }, 'under O nobody');
    await ref('G').update({ parentId: 'R', ...at });
    await until({ G: sorted(carol), N: sorted(carol) }, 'under R again');
    await ref('G').update({ parentId: null, ...at });
    await until({ G: [], N: [] }, 'top level');
    await ref('G').update({ parentId: 'S', ...at });
    await until({ G: sorted(carol, dave), N: sorted(carol, dave) }, 'back under S');
  });

  it('puts a wrong list right', async () => {
    await ref('G').update({ inheritedIds: [bob.pid] });
    await until({ G: sorted(carol, dave), N: sorted(carol, dave) }, 'corrected');
  });

  it('brings no Inbox row, project card or History for the subtasks', async () => {
    await sleep(3000);
    const inbox = await db.collection(`people/${carol.pid}/inbox`).get();
    expect(inbox.docs.map((d) => d.get('taskId') as string)).toEqual(['R']);
    const card = (await db.doc(`projectCards/${P}`).get()).get('accessIds') as string[];
    expect(card).toContain(carol.pid);
    for (const id of ['S', 'G', 'N']) {
      const audit = await ref(id).collection('audit').get();
      expect(audit.docs.filter((d) => JSON.stringify(d.data()).includes('inheritedIds'))).toEqual(
        [],
      );
      expect((await ref(id).get()).get('responsibleIds')).not.toContain(carol.pid);
    }
  });

  it('a move to another project keeps the people inside it and drops those above', async () => {
    await assign('G', bob);
    await until({ N: sorted(bob, carol, dave) }, 'bob above N');
    await alice.call<MoveTaskResult>('moveTask', { projectId: P, taskId: 'G', toProjectId: P2 });
    expect(await above('G', P2)).toEqual([]);
    expect(await above('N', P2)).toEqual(sorted(bob));
    await sleep(2000);
    expect(await above('N', P2)).toEqual(sorted(bob));
  });

  it('unassigning takes the access away at every level', async () => {
    await ref('G2').set(newTask({ parentId: 'S', ancestorIds: ['R', 'S'] }));
    await until({ G2: sorted(carol, dave) }, 'G2 filled');
    await assign('R');
    await until(
      { S: [], M: sorted(dave), G2: sorted(dave), A: sorted(dave), D: sorted(dave) },
      'carol out',
    );
    await assign('S');
    await until({ S: [], M: [], G2: [], A: [], D: [] }, 'dave out');
  });

  it('many quick changes end with the last one', async () => {
    for (const people of [[carol], [carol, dave], [], [bob], [dave]]) await assign('R', ...people);
    await until({ S: sorted(dave), G2: sorted(dave) }, 'last one wins');
    await sleep(2000);
    expect(await above('G2')).toEqual(sorted(dave));
  });
});

describe('backfill', () => {
  // A project without functions: these are the tasks as they were before KD-77.
  it('counts, writes once and then finds nothing to do', async () => {
    const wipe = await db.collection(`projects/${P}/tasks`).get();
    // Right before the run; the functions put them back too, so only the end state is checked here.
    await Promise.all(
      wipe.docs
        .filter((d) => d.get('parentId') === 'S')
        .map((d) => d.ref.update({ inheritedIds: FieldValue.delete() })),
    );
    await backfillInherited(db, { write: true });
    expect(await above('G2')).toEqual(sorted(dave));
    await sleep(2000);
    const again = await backfillInherited(db, { write: true });
    expect(again).toMatchObject({ todo: 0, written: 0, skipped: 0 });
    expect(again.withPeople).toBeGreaterThan(3);
    expect(await backfillInherited(db, { write: false })).toEqual(again);
  });
});
