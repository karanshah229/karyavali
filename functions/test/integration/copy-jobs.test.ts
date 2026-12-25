/**
 * KD-63 Make a copy and Show in another project for the selected tasks, end to end on the
 * emulators: 250 tasks with subtasks copy fully with one Inbox row per person; a job that stopped
 * anywhere goes on without a second copy; a task that can't be done stays and is named; rights are
 * checked for each task; and a project shows a task once.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mirrorDocId, type TaskSource } from '@karyavali/shared';
import { copyId, copyWork } from '../../src/jobs/copy';
import { linkWork } from '../../src/jobs/link';
import { runJob } from '../../src/jobs/service';
import type { JobWork } from '../../src/jobs/work';
import { cleanup, db, expectStatus, waitFor, type TestUser } from './helpers';
import {
  addTasks,
  failuresOf,
  finished,
  get,
  jobOf,
  listOf,
  rows,
  setProject,
  setRole,
  signUpAll,
  task,
  taskDoc,
  who,
  writeJob,
  type Doc,
} from './job-helpers';

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;

const ALL = { subtasks: true, checklist: true, assignees: true };
const of = (projectId: string, ...ids: string[]): TaskSource[] =>
  ids.map((taskId) => ({ projectId, taskId }));
const tasksIn = async (project: string) =>
  (await db.collection(`projects/${project}/tasks`).get()).docs;
const run = (jobId: string, work?: JobWork) =>
  runJob(db, { personId: alice.pid, jobId, run: 0 }, work ? { work } : {});
const doneRow = async (projectName: string) =>
  (await rows(alice.pid, 'bulk_job_done')).find((d) => d.get('meta.projectName') === projectName);

/** A database whose every write fails: the job stops before, or right after, it wrote a copy. */
function failingDb(at: 'before' | 'after'): Firestore {
  return new Proxy(db, {
    get(target, key) {
      if (key === 'runTransaction')
        return async (fn: Parameters<Firestore['runTransaction']>[0]) => {
          if (at === 'after') await target.runTransaction(fn);
          throw new Error(`stopped ${at}`);
        };
      const v = Reflect.get(target, key) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

beforeAll(async () => {
  await signUpAll();
  ({ alice, bob, carol } = who);
});
afterAll(cleanup);

describe('Make a copy of many tasks', () => {
  it('refuses a bad request, and a project the person can not add to', async () => {
    await setProject('cbA', 'Office', 'OFF');
    await setProject('cbB', 'Garden', 'GRD');
    await addTasks('cbA', ['x1']);
    const base = {
      jobId: 'bad',
      action: 'copy',
      toProjectId: 'cbB',
      tasks: of('cbA', 'x1'),
      copy: ALL,
    };
    for (const o of [
      { tasks: [] },
      { tasks: ['x1'] },
      { tasks: [{ projectId: 'cbA' }] },
      { copy: null },
      { copy: { subtasks: true } },
    ])
      await expectStatus(alice.call('startBulkJob', { ...base, ...o }), 'INVALID_ARGUMENT');
    await expectStatus(carol.call('startBulkJob', base), 'FAILED_PRECONDITION');
    await setRole('cbB', bob.pid, 'viewer');
    await expectStatus(bob.call('startBulkJob', base), 'FAILED_PRECONDITION');
    await expectStatus(alice.call('startBulkJob', { ...base, toProjectId: 'none' }), 'NOT_FOUND');
    expect(await tasksIn('cbB')).toHaveLength(0);
  });

  it('copies 250 tasks with their subtasks, with one Inbox row per person', async () => {
    await setProject('cA', 'Office', 'OFF', { tags: { t1: { name: 'Urgent', color: 'red' } } });
    await setProject('cB', 'Garden', 'GRD', { tags: { g1: { name: 'urgent', color: 'red' } } });
    const ids = Array.from({ length: 250 }, (_, i) => `c${i}`);
    const checklist = [{ id: 'k1', text: 'Buy', done: true, order: 'a0' }];
    await addTasks('cA', ids, { assigneeIds: [carol.pid], tagIds: ['t1'], checklist });
    // Each has a subtask, the first one also a subtask of that.
    const col = db.collection('projects/cA/tasks');
    const batch = db.batch();
    for (const id of ids)
      batch.set(
        col.doc(`${id}s`),
        taskDoc(`${id}s`, { parentId: id, ancestorIds: [id], number: 1000 }),
      );
    batch.set(
      col.doc('deep'),
      taskDoc('deep', { parentId: 'c0s', ancestorIds: ['c0', 'c0s'], number: 1000 }),
    );
    await batch.commit();

    const request = {
      jobId: 'copy250',
      action: 'copy',
      toProjectId: 'cB',
      // A subtask that is selected too goes with its parent, not twice.
      tasks: of('cA', 'c0s', ...ids, 'c1'),
      copy: ALL,
    };
    const [r] = await Promise.all([
      alice.call('startBulkJob', request),
      alice.call('startBulkJob', request),
    ]);
    expect(r).toEqual({ jobId: 'copy250', total: 250 });
    expect(await finished('copy250', 240_000)).toMatchObject({ done: 250, failed: 0 });

    const copies = await tasksIn('cB');
    expect(copies).toHaveLength(501);
    // Numbered once each, without gaps.
    expect(copies.map((d) => d.get('number') as number).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 501 }, (_, i) => i + 1),
    );
    const root = copies.find((d) => d.get('copyOf.taskId') === 'c0');
    expect(root?.data()).toMatchObject({
      title: 'Task c0',
      copyOf: { projectId: 'cA', taskId: 'c0' },
      assigneeIds: [carol.pid],
      tagIds: ['g1'],
      creatorId: alice.pid,
      parentId: null,
      checklist: [{ text: 'Buy', done: false }],
    });
    const sub = copies.find((d) => d.get('title') === 'Task c0s');
    expect(sub?.data()).toMatchObject({
      parentId: root?.id,
      ancestorIds: [root?.id],
      inheritedIds: [carol.pid],
    });
    expect(copies.find((d) => d.get('title') === 'Task deep')?.data()).toMatchObject({
      parentId: sub?.id,
      ancestorIds: [root?.id, sub?.id],
      inheritedIds: [carol.pid],
    });
    // In the order they were selected, at the end of the Status.
    const byOrder = copies
      .filter((d) => d.get('parentId') === null)
      .sort((a, b) => (String(a.get('order')) < String(b.get('order')) ? -1 : 1));
    expect(byOrder.map((d) => d.get('copyOf.taskId') as string)).toEqual(ids);
    // The originals stay, each with its Clones pair.
    expect((await tasksIn('cA')).filter((d) => d.get('deletedAt') === null)).toHaveLength(501);
    await waitFor(
      () => get(`projects/cA/tasks/c0/links/cB__${root?.id}`),
      'the relation on the original',
    );

    const [row, ...more] = await rows(carol.pid, 'assigned_tasks');
    expect(more).toHaveLength(0);
    expect(row?.data()).toMatchObject({
      projectId: 'cB',
      actorIds: [alice.pid],
      meta: { taskCount: 250, projectName: 'Garden' },
    });
    expect(await listOf(carol.pid, row?.id ?? '')).toHaveLength(250);
    // Nothing of its own for any copy, once the server is through with all of them.
    await waitFor(
      async () =>
        (
          await db.getAll(
            ...ids.map((id) =>
              col
                .doc(id)
                .collection('links')
                .doc(
                  `cB__${copyId({ personId: alice.pid, jobId: 'copy250', projectId: 'cA' }, id)}`,
                ),
            ),
          )
        ).every((d) => d.exists),
      'every relation',
      240_000,
    );
    expect((await rows(carol.pid, 'assigned')).filter((d) => d.get('projectId') === 'cB')).toEqual(
      [],
    );
    expect((await doneRow('Garden'))?.get('meta') as Doc).toEqual({
      jobAction: 'copy',
      taskCount: 250,
      failedCount: 0,
      projectName: 'Garden',
    });
  }, 600_000);

  it('copies tasks of several projects, and names those that can not be copied', async () => {
    for (const [id, name] of [
      ['mA', 'Office'],
      ['mB', 'Home'],
      ['mC', 'Mixed'],
    ] as const)
      await setProject(id, name, id.toUpperCase());
    await setProject('mX', 'Secret', 'SEC');
    await addTasks('mA', ['ok1', 'old', 'gone']);
    await addTasks('mB', ['ok2']);
    // Bob's: who made a task sees it.
    await addTasks('mX', ['secret', 'mine'], { creatorId: bob.pid });
    await addTasks('mX', ['below'], {
      parentId: 'mine',
      ancestorIds: ['mine'],
      creatorId: bob.pid,
    });
    await db.doc('projects/mX/tasks/mine').update({ assigneeIds: [alice.pid] });
    // Alice is not in this project: she sees only what is hers.
    await db.doc(`projects/mX/members/${alice.pid}`).delete();
    await db.doc('projects/mA/tasks/old').update({ archived: true });
    await db.doc('projects/mA/tasks/gone').update({ deletedAt: new Date() });
    const linked = mirrorDocId('mB', 'ok2');
    await db.doc(`projects/mA/tasks/${linked}`).set(
      taskDoc(linked, {
        kind: 'mirror',
        title: 'Task ok2',
        source: { projectId: 'mB', taskId: 'ok2' },
        linkState: 'live',
      }),
    );
    await waitFor(
      async () => (await task('mX', 'below'))?.inheritedIds,
      'the subtask to get the people above it',
    );
    await alice.call('startBulkJob', {
      jobId: 'mixed',
      action: 'copy',
      toProjectId: 'mC',
      tasks: [
        ...of('mA', 'ok1', 'old', 'gone', linked),
        ...of('mB', 'ok2'),
        ...of('mX', 'secret', 'mine'),
        ...of('nowhere', 'x'),
      ],
      copy: { subtasks: true, checklist: false, assignees: false },
    });
    expect(await finished('mixed')).toMatchObject({ total: 8, done: 3, failed: 5 });
    // The title of a task she can't see is not told.
    expect((await failuresOf('mixed')).map((f) => [f.code, f.title, f.projectName])).toEqual([
      ['archived', 'Task old', 'Office'],
      ['deleted', 'Task gone', 'Office'],
      ['linked_task', 'Task ok2', 'Office'],
      ['no_access', '', null],
      ['not_found', '', null],
    ]);
    const copies = await tasksIn('mC');
    expect(copies.map((d) => d.get('title') as string).sort()).toEqual([
      'Task below',
      'Task mine',
      'Task ok1',
      'Task ok2',
    ]);
    expect(copies.every((d) => (d.get('assigneeIds') as string[]).length === 0)).toBe(true);
    const list = await listOf(alice.pid, (await doneRow('Mixed'))?.id ?? '');
    expect(list.map((t) => t.code)).toEqual([
      'archived',
      'deleted',
      'linked_task',
      'no_access',
      'not_found',
    ]);
  });

  it('without subtasks, a selected subtask is copied by itself', async () => {
    await setProject('sA', 'Office', 'OFF');
    await addTasks('sA', ['p']);
    await addTasks('sA', ['s'], { parentId: 'p', ancestorIds: ['p'] });
    await alice.call('startBulkJob', {
      jobId: 'alone',
      action: 'copy',
      // Into its own project.
      toProjectId: 'sA',
      tasks: of('sA', 'p', 's'),
      copy: { subtasks: false, checklist: true, assignees: false },
    });
    expect(await finished('alone')).toMatchObject({ total: 2, done: 2 });
    const copies = (await tasksIn('sA')).filter((d) => d.get('copyOf'));
    expect(copies.map((d) => [d.get('title') as string, d.get('parentId') as null])).toHaveLength(
      2,
    );
    expect(copies.every((d) => d.get('parentId') === null)).toBe(true);
  });

  it.each(['before', 'after'] as const)(
    'makes no second copy when a run stopped %s writing one',
    async (at) => {
      const [A, B] = [`r${at}A`, `r${at}B`];
      await setProject(A, 'Office', 'OFF');
      await setProject(B, `Again ${at}`, 'AGN');
      await addTasks(A, ['a1', 'a2'], { assigneeIds: [carol.pid] });
      await addTasks(A, ['sub'], { parentId: 'a1', ancestorIds: ['a1'] });
      await writeJob(`again-${at}`, A, B, ['a1', 'a2'], { action: 'copy', copy: ALL });
      const before = (await rows(carol.pid, 'assigned_tasks')).length;
      let tries = 0;
      await run(`again-${at}`, {
        ...copyWork,
        run: (d, item) =>
          item.taskId === 'a1' && ++tries < 3
            ? copyWork.run(failingDb(at), item)
            : copyWork.run(d, item),
      });
      expect(tries).toBe(3);
      expect(await jobOf(`again-${at}`)).toMatchObject({ state: 'done', done: 2, failed: 0 });
      const copies = await tasksIn(B);
      expect(copies.map((d) => d.get('title') as string).sort()).toEqual([
        'Task a1',
        'Task a2',
        'Task sub',
      ]);
      expect((await get(`projects/${B}`))?.nextNumber).toBe(4);
      // Carol is told about both, once.
      const told = await rows(carol.pid, 'assigned_tasks');
      expect(told).toHaveLength(before + 1);
      expect(told.find((d) => d.get('projectId') === B)?.get('meta.taskCount')).toBe(2);
    },
  );

  it('takes back a copy that keeps failing, and says which task it was', async () => {
    await setProject('uA', 'Office', 'OFF');
    await setProject('uB', 'Garden', 'GRD');
    await addTasks('uA', ['u1', 'u2']);
    await addTasks('uA', ['usub'], { parentId: 'u1', ancestorIds: ['u1'] });
    await writeJob('cundo', 'uA', 'uB', ['u1', 'u2'], { action: 'copy', copy: ALL });
    await run('cundo', {
      ...copyWork,
      run: (d, item) => copyWork.run(item.taskId === 'u1' ? failingDb('after') : d, item),
    });
    expect(await jobOf('cundo')).toMatchObject({ state: 'done', done: 1, failed: 1 });
    expect(await failuresOf('cundo')).toMatchObject([{ taskId: 'u1', code: 'failed' }]);
    expect((await tasksIn('uB')).map((d) => d.get('title') as string)).toEqual(['Task u2']);
    expect(await task('uA', 'usub')).toMatchObject({ deletedAt: null, parentId: 'u1' });
  });

  it('checks the rights again for each task', async () => {
    await setProject('gA', 'Office', 'OFF');
    await setProject('gB', 'Garden', 'GRD');
    await addTasks('gA', ['g1', 'g2']);
    await writeJob('crights', 'gA', 'gB', ['g1', 'g2'], { action: 'copy', copy: ALL });
    await run('crights', {
      ...copyWork,
      run: async (d, item) => {
        const events = await copyWork.run(d, item);
        await setRole('gB', alice.pid, 'viewer');
        return events;
      },
    });
    expect(await failuresOf('crights')).toMatchObject([
      { taskId: 'g2', code: 'target_not_editor' },
    ]);
    expect(await tasksIn('gB')).toHaveLength(1);
  });
});

describe('Show many tasks in another project', () => {
  it('shows each once, and names those that can not be shown', async () => {
    await setProject('lA', 'Office', 'OFF');
    await setProject('lB', 'Shown', 'SHO');
    await setProject('lX', 'Secret', 'SEC');
    await addTasks('lA', ['n1', 'n2', 'was', 'back'], { assigneeIds: [carol.pid] });
    await addTasks('lA', ['n1s'], { parentId: 'n1', ancestorIds: ['n1'] });
    await addTasks('lB', ['own']);
    await addTasks('lX', ['mine'], { assigneeIds: [alice.pid], creatorId: bob.pid });
    await addTasks('lX', ['below'], {
      parentId: 'mine',
      ancestorIds: ['mine'],
      creatorId: bob.pid,
    });
    await db.doc(`projects/lX/members/${alice.pid}`).delete();
    await db.doc('projects/lX').update({ memberIds: [bob.pid] });
    // One is there already, one was there and was removed.
    await alice.call('startBulkJob', {
      jobId: 'first',
      action: 'link',
      toProjectId: 'lB',
      tasks: of('lA', 'was', 'back'),
    });
    expect(await finished('first')).toMatchObject({ done: 2 });
    await db
      .doc(`projects/lB/tasks/${mirrorDocId('lA', 'back')}`)
      .update({ deletedAt: new Date(), lastModifiedBy: alice.pid });

    await alice.call('startBulkJob', {
      jobId: 'show',
      action: 'link',
      toProjectId: 'lB',
      tasks: [
        ...of('lA', 'n1', 'n1s', 'n2', 'was', 'back'),
        ...of('lB', 'own', mirrorDocId('lA', 'was')),
        ...of('lX', 'mine', 'below'),
      ],
    });
    expect(await finished('show')).toMatchObject({ total: 9, done: 5, failed: 4 });
    expect((await failuresOf('show')).map((f) => [f.taskId, f.code])).toEqual([
      ['was', 'already_here'],
      ['own', 'same_project'],
      [mirrorDocId('lA', 'was'), 'linked_task'],
      ['below', 'no_access'],
    ]);
    for (const [p, id] of [
      ['lA', 'n1'],
      ['lA', 'n1s'],
      ['lA', 'back'],
      ['lX', 'mine'],
    ] as const) {
      const there = await task('lB', mirrorDocId(p, id));
      expect(there).toMatchObject({
        kind: 'mirror',
        title: `Task ${id}`,
        creatorId: alice.pid,
        linkState: 'live',
        deletedAt: null,
        assigneeIds: [],
      });
    }
    await waitFor(async () => (await task('lA', 'n1'))?.mirrorCount === 1, 'the count');
    // As for one: nobody is told but the one who did it.
    expect((await rows(carol.pid, 'assigned_tasks')).some((d) => d.get('projectId') === 'lB')).toBe(
      false,
    );
    expect(
      (await rows(alice.pid, 'bulk_job_done')).map((d) => d.get('meta') as Doc),
    ).toContainEqual({ jobAction: 'link', taskCount: 5, failedCount: 4, projectName: 'Shown' });
  });

  it('a second try finds its own work', async () => {
    await setProject('kA', 'Office', 'OFF');
    await setProject('kB', 'Garden', 'GRD');
    await addTasks('kA', ['k1']);
    await writeJob('kagain', 'kA', 'kB', ['k1'], { action: 'link' });
    let tries = 0;
    await run('kagain', {
      ...linkWork,
      run: (d, item) => linkWork.run(++tries === 1 ? failingDb('after') : d, item),
    });
    expect(tries).toBe(2);
    expect(await jobOf('kagain')).toMatchObject({ done: 1, failed: 0 });
    expect(await tasksIn('kB')).toHaveLength(1);
  });
});
