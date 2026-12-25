/** What the tests of server jobs share: projects, tasks and jobs of `who.alice`. */
import { FieldValue } from 'firebase-admin/firestore';
import {
  defaultColumns,
  type BulkJob,
  type BulkJobFailure,
  type BulkListTask,
} from '@karyavali/shared';
import { clearFirestore, db, nextPhone, signUp, waitFor, type TestUser } from './helpers';

/** Alice starts the jobs and owns every project; Bob is a Member; Carol is in none. */
export const who = {} as { alice: TestUser; bob: TestUser; carol: TestUser };
export async function signUpAll(): Promise<void> {
  await clearFirestore();
  [who.alice, who.bob, who.carol] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
}

export type Doc = Record<string, unknown>;

export const get = async (path: string): Promise<Doc | null> =>
  (await db.doc(path).get()).data() ?? null;
export const task = (project: string, id: string) => get(`projects/${project}/tasks/${id}`);
export const jobOf = (id: string) =>
  get(`people/${who.alice.pid}/bulkJobs/${id}`) as Promise<BulkJob | null>;
export const rows = async (pid: string, type: string) =>
  (await db.collection(`people/${pid}/inbox`).where('type', '==', type).get()).docs;
export const listOf = async (pid: string, itemId: string) =>
  (
    await db.collection(`people/${pid}/inbox/${itemId}/taskPages`).orderBy('index').get()
  ).docs.flatMap((d) => d.get('tasks') as BulkListTask[]);
export const failuresOf = async (id: string) =>
  (
    await db.collection(`people/${who.alice.pid}/bulkJobs/${id}/failures`).orderBy('index').get()
  ).docs.map((d) => d.data() as BulkJobFailure);
export const finished = (id: string, ms = 60_000) =>
  waitFor(
    async () => {
      const j = await jobOf(id);
      return j?.state === 'done' ? j : null;
    },
    `job ${id}`,
    ms,
  );

/** Alice owns every project; Bob is a Member of it. */
export async function setProject(
  id: string,
  name: string,
  key: string,
  o: Doc = {},
): Promise<void> {
  await db.doc(`projects/${id}`).set({
    name,
    key,
    nextNumber: 1,
    ownerId: who.alice.pid,
    memberIds: [who.alice.pid, who.bob.pid],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: who.alice.pid,
    ...o,
  });
  for (const [pid, role] of [
    [who.alice.pid, 'owner'],
    [who.bob.pid, 'member'],
  ] as const)
    await setRole(id, pid, role);
}
export const setRole = (project: string, pid: string, role: string) =>
  db.doc(`projects/${project}/members/${pid}`).set({
    role,
    state: 'active',
    addedBy: who.alice.pid,
    addedAt: FieldValue.serverTimestamp(),
    via: 'invite',
  });

export const taskDoc = (id: string, o: Doc = {}) => ({
  kind: 'task',
  title: `Task ${id}`,
  description: '',
  columnId: 'todo',
  statusCategory: 'open',
  order: 'a0',
  priority: null,
  tagIds: [],
  assigneeIds: [],
  completion: { mode: 'any', doneBy: {} },
  creatorId: who.alice.pid,
  archived: false,
  deletedAt: null,
  parentId: null,
  createdAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp(),
  lastModifiedBy: who.alice.pid,
  ...o,
});
/** Adds tasks and waits until the server has given each its number. */
export async function addTasks(
  project: string,
  ids: readonly string[],
  o: Doc = {},
): Promise<void> {
  const col = db.collection(`projects/${project}/tasks`);
  for (let i = 0; i < ids.length; i += 400) {
    const batch = db.batch();
    for (const id of ids.slice(i, i + 400)) batch.set(col.doc(id), taskDoc(id, o));
    await batch.commit();
  }
  await waitFor(
    async () =>
      (await db.getAll(...ids.map((id) => col.doc(id)))).every(
        (d) => typeof d.get('number') === 'number',
      ),
    `${ids.length} tasks to get numbers`,
    240_000,
  );
}

/** A job as `startBulkJob` leaves it, but without its first run: the test runs it itself. */
export async function writeJob(
  id: string,
  from: string,
  to: string,
  taskIds: string[],
  o: Partial<BulkJob> = {},
): Promise<void> {
  const ref = db.doc(`people/${who.alice.pid}/bulkJobs/${id}`);
  await ref
    .collection('pages')
    .doc('00000')
    .set({
      index: 0,
      tasks: taskIds.map((taskId) => ({
        projectId: from,
        projectName: from,
        taskId,
        title: `Task ${taskId}`,
        shortId: null,
      })),
    });
  await ref.set({
    action: 'move',
    projectId: from,
    projectName: from,
    toProjectId: to,
    toProjectName: to,
    total: taskIds.length,
    done: 0,
    failed: 0,
    state: 'running',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    finishedAt: null,
    next: 0,
    run: 0,
    leaseUntilMs: 0,
    startedAt: -1,
    attempts: 0,
    ...o,
  } satisfies BulkJob);
}
