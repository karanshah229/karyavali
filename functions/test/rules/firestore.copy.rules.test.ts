/**
 * Make a copy with subtasks (KD-65), as the app writes it: the copy, its subtasks and their
 * subtasks are new documents saved together, so a parent may be created by the same save.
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
  doc,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { buildTaskCopy, defaultColumns, replaceServerTime } from '@karyavali/shared';

let env: RulesTestEnvironment;
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:28080').split(':');
const columns = defaultColumns();
const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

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
    for (const id of ['P', 'H']) {
      batch.set(doc(db, `projects/${id}`), {
        name: id,
        key: id,
        ownerId: 'alice',
        memberIds: ['alice', 'vic'],
        columns,
        tags: {},
        archived: false,
      });
      batch.set(doc(db, `projects/${id}/members/alice`), { role: 'owner', state: 'active' });
      batch.set(doc(db, `projects/${id}/members/vic`), { role: 'viewer', state: 'active' });
    }
    batch.set(doc(db, 'projects/P/tasks/T'), task('T', null));
    await batch.commit();
  });
});

function task(title: string, parentId: string | null) {
  return {
    kind: 'task' as const,
    title,
    columnId: 'todo',
    statusCategory: 'open' as const,
    order: 'a0',
    tagIds: [],
    assigneeIds: ['alice'],
    parentId,
    archived: false,
    deletedAt: null,
  };
}

/** The save the app makes (apps/mobile data/m3-board.ts copyTask). */
function saveCopy(
  pid: string,
  target: string,
  subtasks: { id: string; parentId: string }[],
): Promise<void> {
  const db = as(pid);
  const copy = buildTaskCopy({
    original: { projectId: 'P', taskId: 'T', task: task('T', null), tags: {} },
    target: { projectId: target, columns, tags: {} },
    title: 'T (copy)',
    includeSubtasks: true,
    includeChecklist: true,
    includeAssignees: true,
    subtasks: subtasks.map((s) => ({ id: s.id, task: task(s.id, s.parentId) })),
    newId: () => doc(collection(db, `projects/${target}/tasks`)).id,
    actorId: pid,
    order: 'a0',
  });
  const batch = writeBatch(db);
  for (const t of [copy.root, ...copy.subtasks])
    batch.set(
      doc(db, `projects/${target}/tasks/${t.id}`),
      replaceServerTime(t.task, serverTimestamp()),
    );
  return batch.commit();
}

const flat = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, parentId: 'T' }));

describe('Make a copy with subtasks', () => {
  it('saves a copy without subtasks', async () => {
    await assertSucceeds(saveCopy('alice', 'P', []));
  });
  it('saves a copy with one subtask, here and in another project', async () => {
    await assertSucceeds(saveCopy('alice', 'P', flat(1)));
    await assertSucceeds(saveCopy('alice', 'H', flat(1)));
  });
  it('saves subtasks of subtasks', async () => {
    await assertSucceeds(
      saveCopy('alice', 'P', [
        ...flat(2),
        { id: 'g', parentId: 's0' },
        { id: 'gg', parentId: 'g' },
      ]),
    );
  });
  it('saves 200 subtasks', async () => {
    await assertSucceeds(saveCopy('alice', 'P', flat(200)));
  });
  it('saves 40 subtasks that each have a subtask', async () => {
    await assertSucceeds(
      saveCopy('alice', 'P', [
        ...flat(40),
        ...flat(40).map((s) => ({ id: `g-${s.id}`, parentId: s.id })),
      ]),
    );
  });
  it('still refuses a Viewer, and a parent that is not in the project', async () => {
    await assertFails(saveCopy('vic', 'P', flat(1)));
    const one = (parentId: string) => ({
      ...task('x', parentId),
      completion: { mode: 'any', doneBy: {} },
      responsibleIds: ['alice'],
      creatorId: 'alice',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastModifiedBy: 'alice',
    });
    const db = as('alice');
    await assertSucceeds(setDoc(doc(db, 'projects/P/tasks/ok'), one('T')));
    await assertFails(setDoc(doc(db, 'projects/P/tasks/x'), one('missing')));
    await assertFails(setDoc(doc(db, 'projects/P/tasks/x'), one('x')));
    await assertFails(setDoc(doc(db, 'projects/H/tasks/x'), one('T')));
  });
});
