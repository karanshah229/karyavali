/**
 * KD-62 Move the selected tasks, end to end on the emulators: 250 tasks move with progress and one
 * Inbox row per person; a task that can't move stays and is named; rights are checked for each
 * task; and a job that stopped anywhere goes on without moving a task twice or leaving it in both
 * projects.
 */
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:29199';

import { getApps } from 'firebase-admin/app';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  defaultColumns,
  type BulkJob,
  type BulkJobFailure,
  type BulkListTask,
  type StartBulkJobResult,
} from '@karyavali/shared';
import { moveWork } from '../../src/jobs/move';
import { JobBusy, runJob } from '../../src/jobs/service';
import type { JobWork } from '../../src/jobs/work';
import { moveTaskSteps } from '../../src/tasks/move';
import {
  cleanup,
  clearFirestore,
  db,
  expectStatus,
  nextPhone,
  PROJECT_ID,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
type Doc = Record<string, unknown>;

const get = async (path: string): Promise<Doc | null> => (await db.doc(path).get()).data() ?? null;
const task = (project: string, id: string) => get(`projects/${project}/tasks/${id}`);
const jobOf = (id: string) => get(`people/${alice.pid}/bulkJobs/${id}`) as Promise<BulkJob | null>;
const rows = async (pid: string, type: string) =>
  (await db.collection(`people/${pid}/inbox`).where('type', '==', type).get()).docs;
const listOf = async (pid: string, itemId: string) =>
  (
    await db.collection(`people/${pid}/inbox/${itemId}/taskPages`).orderBy('index').get()
  ).docs.flatMap((d) => d.get('tasks') as BulkListTask[]);
const failuresOf = async (id: string) =>
  (
    await db.collection(`people/${alice.pid}/bulkJobs/${id}/failures`).orderBy('index').get()
  ).docs.map((d) => d.data() as BulkJobFailure);
const finished = (id: string, ms = 60_000) =>
  waitFor(
    async () => {
      const j = await jobOf(id);
      return j?.state === 'done' ? j : null;
    },
    `job ${id}`,
    ms,
  );

/** Alice owns every project; Bob is a Member of it. */
async function setProject(id: string, name: string, key: string, o: Doc = {}): Promise<void> {
  await db.doc(`projects/${id}`).set({
    name,
    key,
    nextNumber: 1,
    ownerId: alice.pid,
    memberIds: [alice.pid, bob.pid],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
    ...o,
  });
  for (const [pid, role] of [
    [alice.pid, 'owner'],
    [bob.pid, 'member'],
  ] as const)
    await setRole(id, pid, role);
}
const setRole = (project: string, pid: string, role: string) =>
  db.doc(`projects/${project}/members/${pid}`).set({
    role,
    state: 'active',
    addedBy: alice.pid,
    addedAt: FieldValue.serverTimestamp(),
    via: 'invite',
  });

const taskDoc = (id: string, o: Doc = {}) => ({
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
  creatorId: alice.pid,
  archived: false,
  deletedAt: null,
  parentId: null,
  createdAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp(),
  lastModifiedBy: alice.pid,
  ...o,
});
/** Adds tasks and waits until the server has given each its number. */
async function addTasks(project: string, ids: readonly string[], o: Doc = {}): Promise<void> {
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
async function writeJob(id: string, from: string, to: string, taskIds: string[]): Promise<void> {
  const ref = db.doc(`people/${alice.pid}/bulkJobs/${id}`);
  await ref
    .collection('pages')
    .doc('00000')
    .set({
      index: 0,
      tasks: taskIds.map((taskId) => ({ taskId, title: `Task ${taskId}`, shortId: null })),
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
  } satisfies BulkJob);
}
const run = (jobId: string, work?: JobWork) =>
  runJob(db, { personId: alice.pid, jobId, run: 0 }, work ? { work } : {});

/** A database that stops a move: before the tombstones, or right after them. */
function stoppingDb(at: 'before' | 'after', again = false): Firestore {
  // A second try has its numbers already.
  let transactions = again ? 1 : 0;
  return new Proxy(db, {
    get(target, key) {
      if (at === 'before' && key === 'runTransaction')
        return (fn: Parameters<Firestore['runTransaction']>[0]) => {
          // The first takes the numbers, the second writes the tombstones.
          if (++transactions === 2) throw new Error('stopped before');
          return target.runTransaction(fn);
        };
      if (at === 'after' && key === 'collectionGroup')
        return () => {
          throw new Error('stopped after');
        };
      const v = Reflect.get(target, key) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}
const moveInput = (from: string, to: string, taskId: string) => ({
  callerId: alice.pid,
  projectId: from,
  toProjectId: to,
  taskId,
});

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
});
afterAll(cleanup);

describe('startBulkJob', () => {
  it('refuses a bad request, and projects the person may not move between', async () => {
    await setProject('jobA', 'Office', 'OFF');
    await setProject('jobB', 'Garden', 'GRD');
    await addTasks('jobA', ['x1']);
    const base = {
      jobId: 'bad',
      action: 'move',
      projectId: 'jobA',
      toProjectId: 'jobB',
      taskIds: ['x1'],
    };
    for (const o of [{ action: 'copy' }, { taskIds: [] }, { taskIds: ['a/b'] }, { jobId: '' }])
      await expectStatus(alice.call('startBulkJob', { ...base, ...o }), 'INVALID_ARGUMENT');
    await expectStatus(carol.call('startBulkJob', base), 'FAILED_PRECONDITION');
    await setRole('jobB', bob.pid, 'viewer');
    await expectStatus(bob.call('startBulkJob', base), 'FAILED_PRECONDITION');
    await expectStatus(
      alice.call('startBulkJob', { ...base, toProjectId: 'jobA' }),
      'FAILED_PRECONDITION',
    );
    await expectStatus(alice.call('startBulkJob', { ...base, toProjectId: 'none' }), 'NOT_FOUND');
    expect(await task('jobA', 'x1')).toMatchObject({ title: 'Task x1' });
    expect(await jobOf('bad')).toBeNull();
  });

  it('moves 250 tasks with progress, one Inbox row per person, and starts nothing twice', async () => {
    await setProject('bigA', 'Office', 'OFF');
    await setProject('bigB', 'Garden', 'GRD');
    const ids = Array.from({ length: 250 }, (_, i) => `big${i}`);
    await addTasks('bigA', ids, { assigneeIds: [carol.pid] });
    // A subtask in the selection goes with its parent, with the people it has from above (KD-77).
    await addTasks('bigA', ['bigsub'], { parentId: 'big0' });
    await waitFor(
      async () => (await task('bigA', 'bigsub'))?.inheritedIds,
      'the subtask to get the people above it',
    );
    const request = {
      jobId: 'big',
      action: 'move',
      projectId: 'bigA',
      toProjectId: 'bigB',
      taskIds: ['bigsub', ...ids],
    };
    const [r] = await Promise.all([
      alice.call<StartBulkJobResult>('startBulkJob', request),
      alice.call('startBulkJob', request),
    ]);
    expect(r).toEqual({ jobId: 'big', total: 250 });
    const seen = new Set<number>();
    const job = await waitFor(
      async () => {
        const j = await jobOf('big');
        if (j) seen.add(j.done);
        return j?.state === 'done' ? j : null;
      },
      'the 250 tasks',
      240_000,
    );
    expect(job).toMatchObject({ total: 250, done: 250, failed: 0 });
    expect([...seen].filter((n) => n > 0 && n < 250).length).toBeGreaterThan(3);
    expect(await alice.call('startBulkJob', request)).toEqual({ jobId: 'big', total: 250 });

    const there = (await db.collection('projects/bigB/tasks').get()).docs;
    expect(there).toHaveLength(251);
    expect(new Set(there.map((d) => d.get('number') as number)).size).toBe(251);
    expect(await task('bigB', 'bigsub')).toMatchObject({
      parentId: 'big0',
      ancestorIds: ['big0'],
      inheritedIds: [carol.pid],
    });
    const left = await db.collection('projects/bigA/tasks').where('deletedAt', '==', null).get();
    expect(left.size).toBe(0);

    const [row, ...more] = await rows(carol.pid, 'moved_tasks');
    expect(more).toHaveLength(0);
    expect(row?.data()).toMatchObject({
      projectId: 'bigB',
      actorIds: [alice.pid],
      meta: { taskCount: 250, projectName: 'Office', toProjectName: 'Garden' },
    });
    const list = await listOf(carol.pid, row?.id ?? '');
    expect(list).toHaveLength(250);
    expect(list[0]).toMatchObject({ projectId: 'bigB', projectName: 'Garden' });
    expect(await rows(carol.pid, 'moved_project')).toHaveLength(0);
    const done = await rows(alice.pid, 'bulk_job_done');
    expect(done.map((d) => d.get('meta') as Doc)).toEqual([
      { jobAction: 'move', taskCount: 250, failedCount: 0, projectName: 'Garden' },
    ]);
    // What the server needed for it is gone; the result stays.
    await waitFor(
      async () => (await db.collection(`people/${alice.pid}/bulkJobs/big/runs`).get()).empty,
      'the job to be tidied up',
    );
  }, 600_000);

  it('leaves tasks that cannot move where they are, and names them', async () => {
    await setProject('mixA', 'Office', 'OFF');
    await setProject('mixB', 'Garden', 'GRD');
    await addTasks('mixA', ['ok1', 'ok2', 'old', 'gone', 'elsewhere']);
    await db.doc('projects/mixA/tasks/old').update({ archived: true });
    await db.doc('projects/mixA/tasks/gone').update({ deletedAt: FieldValue.serverTimestamp() });
    await alice.call('moveTask', { projectId: 'mixA', taskId: 'elsewhere', toProjectId: 'jobA' });
    await alice.call('startBulkJob', {
      jobId: 'mix',
      action: 'move',
      projectId: 'mixA',
      toProjectId: 'mixB',
      taskIds: ['ok1', 'old', 'gone', 'elsewhere', 'never', 'ok2'],
    });
    expect(await finished('mix')).toMatchObject({ total: 6, done: 2, failed: 4 });
    expect((await failuresOf('mix')).map((f) => [f.taskId, f.code, f.title])).toEqual([
      ['old', 'archived', 'Task old'],
      ['gone', 'deleted', 'Task gone'],
      ['elsewhere', 'moved', 'Task elsewhere'],
      ['never', 'not_found', ''],
    ]);
    expect(await task('mixA', 'old')).toMatchObject({ archived: true, title: 'Task old' });
    expect((await db.collection('projects/mixB/tasks').get()).docs.map((d) => d.id).sort()).toEqual(
      ['ok1', 'ok2'],
    );
    const row = (await rows(alice.pid, 'bulk_job_done')).find(
      (d) => (d.get('meta.failedCount') as number) === 4,
    );
    expect((await listOf(alice.pid, row?.id ?? '')).map((t) => t.code)).toEqual([
      'archived',
      'deleted',
      'moved',
      'not_found',
    ]);
  });
});

describe('a run', () => {
  it('checks the rights again for each task', async () => {
    await setProject('rigA', 'Office', 'OFF');
    await setProject('rigB', 'Garden', 'GRD');
    await addTasks('rigA', ['r1', 'r2', 'r3']);
    await writeJob('rights', 'rigA', 'rigB', ['r1', 'r2', 'r3']);
    await run('rights', {
      ...moveWork,
      run: async (d, item) => {
        const events = await moveWork.run(d, item);
        // Meanwhile someone else makes Alice a Viewer of the target.
        if (item.taskId === 'r1') await setRole('rigB', alice.pid, 'viewer');
        return events;
      },
    });
    expect(await jobOf('rights')).toMatchObject({ state: 'done', done: 1, failed: 2 });
    expect((await failuresOf('rights')).map((f) => f.code)).toEqual([
      'target_not_editor',
      'target_not_editor',
    ]);
    expect(await task('rigB', 'r2')).toBeNull();
    expect((await task('rigA', 'r2'))?.movedTo ?? null).toBeNull();
  });

  it.each(['before', 'after'] as const)(
    'goes on with a move that stopped %s the task left its old project',
    async (at) => {
      const [A, B] = [`stop${at}A`, `stop${at}B`];
      await setProject(A, 'Office', 'OFF');
      await setProject(B, 'Garden', 'GRD');
      await addTasks(A, ['s1', 's2'], { assigneeIds: [carol.pid] });
      await addTasks(A, ['sub'], { parentId: 's1' });
      const before = (await rows(carol.pid, 'moved_tasks')).length;
      await writeJob(`stop-${at}`, A, B, ['s1', 's2']);
      await expect(moveTaskSteps(stoppingDb(at), moveInput(A, B, 's1'))).rejects.toThrow(
        `stopped ${at}`,
      );
      const half = await task(B, 's1');
      expect(half).not.toBeNull();

      await run(`stop-${at}`);
      expect(await jobOf(`stop-${at}`)).toMatchObject({ state: 'done', done: 2, failed: 0 });
      for (const id of ['s1', 's2', 'sub'])
        expect(await task(A, id)).toMatchObject({ movedTo: { projectId: B, taskId: id } });
      // The number it got at first, and one History entry.
      expect((await task(B, 's1'))?.number).toBe(half?.number);
      const audit = await db.collection(`projects/${B}/tasks/s1/audit`).get();
      expect(audit.docs.filter((d) => d.get('type') === 'moved_project')).toHaveLength(1);
      expect((await db.collection(`projects/${A}/tasks/s1/audit`).get()).size).toBeLessThan(2);
      expect((await rows(carol.pid, 'moved_tasks')).length).toBe(before + 1);
    },
  );

  it('takes back a move that keeps failing, and says which task it was', async () => {
    await setProject('undoA', 'Office', 'OFF');
    await setProject('undoB', 'Garden', 'GRD');
    await addTasks('undoA', ['u1', 'u2', 'blocker']);
    await addTasks('undoA', ['usub'], { parentId: 'u1' });
    const link = (otherTaskId: string, type: string) => ({
      type,
      otherProjectId: 'undoA',
      otherTaskId,
      createdBy: alice.pid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      deletedAt: null,
      lastModifiedBy: alice.pid,
    });
    await db.doc('projects/undoA/tasks/u1/links/undoA__blocker').set(link('blocker', 'blocked_by'));
    await waitFor(() => get('projects/undoA/tasks/blocker/links/undoA__u1'), 'the other side');
    const bucket = getStorage(getApps()[0]).bucket(`${PROJECT_ID}.appspot.com`);
    await bucket.file('attachments/undoA/u1/a1/file').save('hello');
    await db.doc('projects/undoA/tasks/u1/attachments/a1').set({
      uploaderId: alice.pid,
      name: 'a.txt',
      mime: 'text/plain',
      size: 5,
      storagePath: 'attachments/undoA/u1/a1/file',
      thumbPath: null,
      commentId: null,
      createdAt: FieldValue.serverTimestamp(),
      deletedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });

    await writeJob('undo', 'undoA', 'undoB', ['u1', 'u2']);
    let tries = 0;
    await run('undo', {
      ...moveWork,
      run: async (d, item) => {
        if (item.taskId !== 'u1') return moveWork.run(d, item);
        try {
          return await moveWork.run(stoppingDb('before', tries > 0), item);
        } finally {
          tries++;
          expect(await task('undoB', 'u1')).not.toBeNull();
        }
      },
    });
    expect(tries).toBe(3);
    expect(await jobOf('undo')).toMatchObject({ state: 'done', done: 1, failed: 1 });
    expect(await failuresOf('undo')).toMatchObject([{ taskId: 'u1', code: 'failed' }]);
    for (const id of ['u1', 'usub']) {
      expect(await task('undoB', id)).toBeNull();
      expect((await task('undoA', id))?.movedTo ?? null).toBeNull();
    }
    expect(await get('projects/undoA/tasks/blocker/links/undoA__u1')).toMatchObject({
      otherProjectId: 'undoA',
      otherTaskId: 'u1',
    });
    expect(await get('projects/undoA/tasks/blocker/links/undoB__u1')).toBeNull();
    expect((await bucket.file('attachments/undoA/u1/a1/file').exists())[0]).toBe(true);
    expect((await bucket.file('attachments/undoB/u1/a1/file').exists())[0]).toBe(false);

    // "Try again" right after: it moves, file and all.
    await alice.call('startBulkJob', {
      jobId: 'undo2',
      action: 'move',
      projectId: 'undoA',
      toProjectId: 'undoB',
      taskIds: ['u1'],
    });
    expect(await finished('undo2')).toMatchObject({ done: 1, failed: 0 });
    expect(await task('undoB', 'usub')).toMatchObject({ parentId: 'u1' });
    await new Promise((r) => setTimeout(r, 2000));
    expect((await bucket.file('attachments/undoB/u1/a1/file').exists())[0]).toBe(true);
  });

  it('works alone: a second delivery waits, and later finds nothing to do', async () => {
    await setProject('dupA', 'Office', 'OFF');
    await setProject('dupB', 'Garden', 'GRD');
    await addTasks('dupA', ['d1', 'd2', 'd3']);
    await writeJob('dup', 'dupA', 'dupB', ['d1', 'd2', 'd3']);
    // The second one comes while the first is at its first task.
    let second: unknown;
    await run('dup', {
      ...moveWork,
      run: async (d, item) => {
        second ??= await run('dup').catch((err: unknown) => err);
        return moveWork.run(d, item);
      },
    });
    expect(second).toBeInstanceOf(JobBusy);
    expect(await run('dup')).toBe('over');
    expect(await jobOf('dup')).toMatchObject({ state: 'done', done: 3 });
    expect((await get('projects/dupB'))?.nextNumber).toBe(4);
  });

  it('gives up on a task that stops the function again and again', async () => {
    await setProject('dieA', 'Office', 'OFF');
    await setProject('dieB', 'Garden', 'GRD');
    await addTasks('dieA', ['k1', 'k2']);
    await writeJob('die', 'dieA', 'dieB', ['k1', 'k2']);
    // As three runs leave it that ended while k1 was moving.
    await expect(
      moveTaskSteps(stoppingDb('before'), moveInput('dieA', 'dieB', 'k1')),
    ).rejects.toThrow();
    await db
      .doc(`people/${alice.pid}/bulkJobs/die`)
      .update({ startedAt: 0, attempts: 3, leaseUntilMs: Date.now() - 1 });
    await run('die');
    expect(await jobOf('die')).toMatchObject({ state: 'done', done: 1, failed: 1 });
    expect(await task('dieB', 'k1')).toBeNull();
    expect(await task('dieB', 'k2')).not.toBeNull();
  });

  it('of two moves to different projects, one wins and the task is in one place', async () => {
    await setProject('raceA', 'Office', 'OFF');
    await setProject('raceB', 'Garden', 'GRD');
    await setProject('raceC', 'Home', 'HOM');
    await addTasks('raceA', ['q1']);
    await expect(
      moveTaskSteps(stoppingDb('before'), moveInput('raceA', 'raceB', 'q1')),
    ).rejects.toThrow();
    await alice.call('moveTask', { projectId: 'raceA', taskId: 'q1', toProjectId: 'raceC' });
    await writeJob('race', 'raceA', 'raceB', ['q1']);
    await run('race');
    expect(await failuresOf('race')).toMatchObject([{ code: 'moved' }]);
    expect(await task('raceB', 'q1')).toBeNull();
    expect(await task('raceC', 'q1')).toMatchObject({ movedTo: null });
  });
});
