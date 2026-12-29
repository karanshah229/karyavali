/** KD-91: `waitingFor` on tasks that waited before it existed. In the project without triggers. */
import { ANN, BOB, taskDoc, ts } from './repeated-helpers';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect, it } from 'vitest';
import { backfillWaiting } from '../../src/approval/waiting-backfill';
import { db } from './helpers';

const finished = { assigneeIds: [ANN], completion: { mode: 'any', doneBy: { [ANN]: ts() } } };
const waitingFor = async (path: string) =>
  ((await db.doc(`projects/${path}`).get()).get('waitingFor') ?? null) as string | null;

beforeAll(async () => {
  // Other tests use this project too.
  await db.recursiveDelete(db.collection('projects'));
  const project = { ownerId: ANN, memberIds: [ANN, BOB], columns: [], archived: false };
  await db.doc('projects/one').set({ ...project, approver: BOB });
  await db.doc('projects/two').set(project);
  // Named on the account, and nobody has noted that BOB can't approve here.
  await db.doc('projects/three').set({ ...project, ownerApprover: BOB });
  for (const p of ['one', 'two', 'three']) {
    const members = db.collection(`projects/${p}/members`);
    await members.doc(ANN).set({ role: 'owner', state: 'active' });
    await members.doc(BOB).set({ role: p === 'three' ? 'viewer' : 'member', state: 'active' });
  }
  const tasks = {
    'one/tasks/waits': finished,
    'one/tasks/right': { ...finished, waitingFor: BOB },
    'one/tasks/wrong': { waitingFor: BOB },
    'one/tasks/open': {},
    'one/tasks/gone': { ...finished, deletedAt: ts() },
    'two/tasks/waits': { ...finished, approver: BOB },
    'two/tasks/free': finished,
    'three/tasks/waits': finished,
  };
  for (const [at, over] of Object.entries(tasks)) await db.doc(`projects/${at}`).set(taskDoc(over));
});

it('writes only what is wrong, once', async () => {
  const lines: string[] = [];
  const plan = { projects: 3, waiting: 4, todo: 4 };
  const dry = await backfillWaiting(db, { write: false, log: (line) => lines.push(line) });
  expect(dry).toMatchObject({ ...plan, written: 0 });
  expect(lines.sort()).toEqual([
    'projects/one/tasks/waits',
    'projects/one/tasks/wrong',
    'projects/three/tasks/waits',
    'projects/two/tasks/waits',
  ]);
  expect(await waitingFor('one/tasks/waits')).toBeNull();

  const out = execFileSync(
    process.execPath,
    ['scripts/waiting-backfill.mjs', '--project', 'demo-repeated-events', '--write'],
    {
      cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
      encoding: 'utf8',
    },
  );
  expect(out).toContain('waiting 4 · to write 4 · written 4');
  expect(await waitingFor('one/tasks/waits')).toBe(BOB);
  expect(await waitingFor('two/tasks/waits')).toBe(BOB);
  expect(await waitingFor('three/tasks/waits')).toBe(ANN);
  expect(await waitingFor('one/tasks/wrong')).toBeNull();
  expect(await waitingFor('two/tasks/free')).toBeNull();
  expect(await backfillWaiting(db, { write: true })).toMatchObject({ todo: 0, written: 0 });
});
