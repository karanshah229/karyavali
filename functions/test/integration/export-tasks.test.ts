/** Export of selected tasks (KD-64): the file holds exactly those, or there is no file. */
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:29199';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { getApps } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import { parseCsv, type ExportResult, type KaryavaliExport } from '@karyavali/shared';
import { cleanup, db, PROJECT_ID, type CallError, type TestUser } from './helpers';
import { addTasks, get, setProject, setRole, signUpAll, who, type Doc } from './job-helpers';

const read = async (r: ExportResult) =>
  (await getStorage(getApps()[0]).bucket(`${PROJECT_ID}.appspot.com`).file(r.path).download())[0];
const refs = (projectId: string, ids: readonly string[]) =>
  ids.map((taskId) => ({ projectId, taskId }));
const run = (by: TestUser, tasks: unknown, o: Doc = {}) =>
  by.call<ExportResult>('exportData', { scope: 'tasks', format: 'csv', tasks, ...o });
const json = async (by: TestUser, tasks: unknown) =>
  JSON.parse((await read(await run(by, tasks, { format: 'json' }))).toString()) as KaryavaliExport;
const refusal = async (call: Promise<unknown>) =>
  call.then(
    () => 'made a file',
    (e: unknown) => (e as CallError).status,
  );
const titles = (csv: Buffer) =>
  parseCsv(csv.toString('utf8').slice(1))
    .rows.slice(1)
    .map((r) => r[1]);

/** Waits until the triggers have stopped changing the project's tasks. */
async function settled(projectId: string) {
  let last = '';
  for (let same = 0; same < 4;) {
    await new Promise((r) => setTimeout(r, 1000));
    const { docs } = await db.collection(`projects/${projectId}/tasks`).get();
    const now = String(Math.max(...docs.map((d) => d.updateTime.toMillis())));
    same = now === last ? same + 1 : 0;
    last = now;
  }
}

beforeAll(async () => {
  await signUpAll();
  await setProject('eH', 'Home', 'HOME', { description: 'Only for members' });
  await setProject('eG', 'Garden', 'GRD');
  await addTasks('eH', ['a', 'b', 'c']);
  await addTasks('eH', ['old'], { archived: true });
  await addTasks('eH', ['sub'], { parentId: 'a', ancestorIds: ['a'] });
  await addTasks('eH', ['carols'], { assigneeIds: [who.carol.pid] });
  await addTasks('eG', ['g']);
  await db.doc('projects/eH/rules/r').set({ name: 'A rule', enabled: true, order: 'a0' });
}, 120_000);
afterAll(cleanup);

describe('export of selected tasks', () => {
  it('holds exactly them, in their order: no other task, no subtask, archived when selected', async () => {
    const r = await run(who.alice, refs('eH', ['c', 'a', 'old', 'c']), { includeArchived: false });
    expect(r.fileName).toMatch(/^HOME-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(titles(await read(r))).toEqual(['Task c', 'Task a', 'Task old']);
    expect(await get(`people/${who.alice.pid}/exports/${r.exportId}`)).toMatchObject({
      scope: 'tasks',
      projectId: 'eH',
    });
  });

  it('puts tasks of several projects in one file: a zip, or JSON without rules', async () => {
    const tasks = [...refs('eH', ['a', 'sub']), ...refs('eG', ['g'])];
    const zip = await run(who.alice, tasks);
    expect(zip.fileName).toMatch(/^karyavali-.*\.zip$/);
    const bytes = (await read(zip)).toString('latin1');
    expect(bytes).toMatch(/HOME-[\d-]+\.csv/);
    expect(bytes).toMatch(/GRD-[\d-]+\.csv/);
    const doc = await json(who.alice, tasks);
    expect(doc.projects.map((p) => [p.id, p.tasks.map((t) => t.id)])).toEqual([
      ['eH', ['a', 'sub']],
      ['eG', ['g']],
    ]);
    expect(doc.projects[0]).not.toHaveProperty('rules');
    expect(doc.projects[0]?.description).toBe('Only for members');
  });

  it('is for everyone who sees the tasks: a Viewer, and someone with one task only', async () => {
    await setRole('eG', who.bob.pid, 'viewer');
    expect(titles(await read(await run(who.bob, refs('eG', ['g']))))).toEqual(['Task g']);
    const doc = await json(who.carol, refs('eH', ['carols']));
    expect(doc.projects[0]?.tasks.map((t) => t.id)).toEqual(['carols']);
    // As much of the project as they see in the app.
    expect(doc.projects[0]?.description).toBeNull();
  });

  it('refuses the whole file for one task that is not theirs to see, or gone', async () => {
    await addTasks('eH', ['bin', 'away']);
    await db.doc('projects/eH/tasks/bin').update({ deletedAt: FieldValue.serverTimestamp() });
    await db.doc('projects/eH/tasks/away').update({ movedTo: { projectId: 'eG', taskId: 'x' } });
    const before = (await get(`people/${who.carol.pid}`))?.exportCount;
    expect(await refusal(run(who.carol, refs('eH', ['carols', 'a'])))).toBe('FAILED_PRECONDITION');
    expect(await refusal(run(who.carol, refs('eG', ['g'])))).toBe('FAILED_PRECONDITION');
    expect((await get(`people/${who.carol.pid}`))?.exportCount).toEqual(before);
    for (const id of ['bin', 'away', 'never'])
      expect(await refusal(run(who.alice, refs('eH', ['a', id])))).toBe('FAILED_PRECONDITION');
    expect(await refusal(run(who.alice, refs('nowhere', ['a'])))).toBe('FAILED_PRECONDITION');
    for (const bad of [undefined, [], [{ projectId: 'eH' }], refs('eH', ['a/b'])])
      expect(await refusal(run(who.alice, bad))).toBe('INVALID_ARGUMENT');
  });

  it('takes more tasks than one read holds', async () => {
    const ids = Array.from({ length: 310 }, (_, i) => `m${i}`);
    await addTasks('eG', ids);
    const doc = await json(who.alice, refs('eG', ids));
    expect(doc.projects[0]?.tasks.map((t) => t.id)).toEqual(ids);
    // The next test file shares the emulator: don't leave it the triggers of these tasks.
    await settled('eG');
  }, 300_000);
});
