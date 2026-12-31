/**
 * KD-48 bulk changes: the record under a person, `bulkId` on tasks, and that a full group of
 * BULK_BATCH tasks passes the rules (which allow 1,000 expressions per batch).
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
  arrayRemove,
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BULK_BATCH,
  buildBulkChange,
  buildPin,
  bulkPatch,
  defaultColumns,
  pinId,
  type BulkAction,
  type BulkFields,
  type BulkItem,
  type Role,
} from '@karyavali/shared';

let env: RulesTestEnvironment;
const columns = defaultColumns();

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}
const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

/** A full repeating subtask: the most the rules ever have to check. */
const heavy = (id: string) => ({
  kind: 'task',
  title: `Task ${id}`,
  description: 'Notes',
  columnId: 'todo',
  statusCategory: 'open',
  order: 'a0',
  priority: 'high',
  tagIds: ['g1', 'g2'],
  assigneeIds: ['carol', 'bob'],
  responsibleIds: ['carol', 'bob'],
  completion: { mode: 'any', doneBy: {} },
  creatorId: 'alice',
  parentId: 'parent',
  ancestorIds: ['parent'],
  checklist: Array.from({ length: 20 }, (_, i) => ({
    id: `c${i}`,
    text: `Item ${i}`,
    done: false,
  })),
  fields: { f1: 1, f2: 'two', f3: true },
  dueDate: '2026-12-31',
  dueHasTime: false,
  recurrence: {
    freq: 'weekly',
    interval: 1,
    byWeekday: ['mon', 'thu'],
    monthMode: 'day',
    ends: { type: 'never' },
    basis: 'due',
    tz: 'Asia/Kolkata',
    anchor: { day: 28 },
    seriesId: id,
    index: 0,
  },
  archived: false,
  deletedAt: null,
  lastModifiedBy: 'alice',
});
const ids = Array.from({ length: BULK_BATCH }, (_, i) => `t${i}`);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-karyavali',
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
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore() as unknown as Firestore;
    const batch = writeBatch(db);
    batch.set(doc(db, 'projects/P'), {
      name: 'Home',
      key: 'HOME',
      ownerId: 'alice',
      memberIds: ['alice', 'bob', 'vic'],
      columns,
      archived: false,
    });
    for (const [pid, role] of [
      ['alice', 'owner'],
      ['bob', 'member'],
      ['vic', 'viewer'],
    ] as const)
      batch.set(doc(db, `projects/P/members/${pid}`), { role, state: 'active' });
    batch.set(doc(db, 'projects/P/tasks/parent'), { ...heavy('parent'), parentId: null });
    for (const id of ids) batch.set(doc(db, `projects/P/tasks/${id}`), heavy(id));
    batch.set(doc(db, 'people/alice/bulkChanges/b0'), {
      action: 'status',
      expected: 300,
      state: 'open',
    });
    batch.set(doc(db, 'people/alice/bulkChanges/b0/parts/P~t0'), { events: [] });
    batch.set(doc(db, 'people/alice/inbox/row'), { type: 'completed_tasks', readAt: null });
    batch.set(doc(db, 'people/alice/inbox/row/taskPages/00000'), { index: 0, tasks: [] });
    await batch.commit();
  });
});

const lists = {
  add: (l: string[]) => arrayUnion(...l),
  remove: (l: string[]) => arrayRemove(...l),
};
function group(
  pid: string,
  role: Role | null,
  action: BulkAction,
  columnId?: string,
  personIds?: string[],
  fields?: BulkFields,
) {
  const db = as(pid);
  const batch = writeBatch(db);
  for (const id of ids) {
    const task = { ...heavy(id), id, projectId: 'P' } as unknown as BulkItem['task'];
    batch.update(
      doc(db, `projects/P/tasks/${id}`),
      bulkPatch<unknown>(
        action,
        { task, role, project: { columns } },
        {
          pid,
          bulkId: 'b1',
          order: 'a1',
          columnId: columnId ?? null,
          ...(personIds ? { personIds } : {}),
          ...(fields ? { fields } : {}),
          toTime: (ms) => Timestamp.fromMillis(ms),
          lists,
        },
        serverTimestamp(),
      ),
    );
  }
  return batch.commit();
}

describe('a full group of tasks', () => {
  it('is accepted from a Member, with bulkId on every task', async () => {
    await assertSucceeds(
      setDoc(
        doc(as('bob'), 'people/bob/bulkChanges/b1'),
        buildBulkChange<unknown>({ action: 'status', expected: BULK_BATCH }, serverTimestamp()),
      ),
    );
    await assertSucceeds(group('bob', 'member', 'status', 'done'));
    expect((await getDoc(doc(as('bob'), 'projects/P/tasks/t99'))).get('bulkId')).toBe('b1');
  });

  it('is accepted from an assignee who only has access to these tasks', async () => {
    await assertSucceeds(group('carol', null, 'complete'));
  });

  it('is refused from a Viewer', async () => {
    await assertFails(group('vic', 'viewer', 'status', 'done'));
  });
});

describe('Archive, Delete and Restore', () => {
  /** A Linked task and an ordinary one, besides the full group. */
  const seed = (fields: Record<string, unknown>) =>
    env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore() as unknown as Firestore;
      const batch = writeBatch(db);
      for (const id of ids) batch.update(doc(db, `projects/P/tasks/${id}`), fields);
      await batch.commit();
    });
  const deleted = { deletedAt: new Date(), deletedWith: null };

  it('takes a full group from a Member: archive, unarchive, delete, restore', async () => {
    for (const action of ['archive', 'unarchive', 'delete', 'restore'] as const) {
      await assertSucceeds(
        setDoc(
          doc(as('bob'), `people/bob/bulkChanges/${action}`),
          buildBulkChange<unknown>({ action, expected: BULK_BATCH }, serverTimestamp()),
        ),
      );
      await assertSucceeds(group('bob', 'member', action));
    }
    const task = await getDoc(doc(as('bob'), 'projects/P/tasks/t99'));
    expect(task.get('deletedAt')).toBeNull();
    expect(task.get('archived')).toBe(false);
  });

  it('takes all but Restore from an assignee outside the project (KD-77)', async () => {
    for (const action of ['archive', 'unarchive', 'delete'] as const)
      await assertSucceeds(group('carol', null, action));
    await assertFails(group('carol', null, 'restore'));
  });

  it('is refused from a Viewer', async () => {
    await assertFails(group('vic', 'viewer', 'archive'));
    await assertFails(group('vic', 'viewer', 'delete'));
    await seed({ archived: true });
    await assertFails(group('vic', 'viewer', 'unarchive'));
    await seed({ archived: false, ...deleted });
    await assertFails(group('vic', 'viewer', 'restore'));
    await assertFails(group('carol', null, 'restore'));
    await assertSucceeds(group('alice', 'owner', 'restore'));
  });

  it('works on Linked tasks: archive, remove, restore', async () => {
    await seed({ kind: 'mirror', assigneeIds: [], linkState: 'live', snapshot: {} });
    for (const action of ['archive', 'unarchive', 'delete', 'restore'] as const)
      await assertSucceeds(group('bob', 'member', action));
  });
});

describe('Assign, Unassign and Unassign me (KD-59)', () => {
  const people = async () => {
    const t = await getDoc(doc(as('bob'), 'projects/P/tasks/t99'));
    return [t.get('assigneeIds') as string[], t.get('responsibleIds') as string[]];
  };

  it('takes a full group from a Member; the people already there stay', async () => {
    for (const action of ['assign', 'unassign', 'unassign_me'] as const)
      await assertSucceeds(
        setDoc(
          doc(as('bob'), `people/bob/bulkChanges/${action}`),
          buildBulkChange<unknown>({ action, expected: BULK_BATCH }, serverTimestamp()),
        ),
      );
    // Also someone outside the project, as on one task.
    await assertSucceeds(group('bob', 'member', 'assign', undefined, ['alice', 'dan']));
    const all = ['carol', 'bob', 'alice', 'dan'];
    expect(await people()).toEqual([all, all]);
    await assertSucceeds(group('bob', 'member', 'unassign', undefined, ['carol']));
    expect(await people()).toEqual([all.slice(1), all.slice(1)]);
  });

  it('lets an assignee outside the project change people, and leave (KD-77)', async () => {
    await assertSucceeds(group('carol', null, 'assign', undefined, ['dan']));
    await assertSucceeds(group('carol', null, 'unassign', undefined, ['bob']));
    expect(await people()).toEqual([
      ['carol', 'dan'],
      ['carol', 'dan'],
    ]);
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore() as unknown as Firestore;
      const batch = writeBatch(db);
      for (const id of ids) batch.set(doc(db, `projects/P/tasks/${id}`), heavy(id));
      await batch.commit();
    });
    await assertSucceeds(group('carol', null, 'unassign_me'));
    expect(await people()).toEqual([['bob'], ['bob']]);
  });

  it('is refused from a Viewer who is not assigned', async () => {
    await assertFails(group('vic', 'viewer', 'assign', undefined, ['vic']));
    await assertFails(group('vic', 'viewer', 'unassign', undefined, ['bob']));
  });
});

describe('Due date, Priority, Tags and Pin (KD-60)', () => {
  const changes = [
    ['due', { due: { kind: 'day', day: '2027-01-05', time: '09:00' } }],
    ['due', { due: { kind: 'day', day: '2027-01-05' } }],
    ['priority', { priority: 'low' }],
    ['tags', { tags: { add: ['g3'], remove: [] } }],
    ['tags', { tags: { add: [], remove: ['g1'] } }],
    ['due', { due: { kind: 'clear' } }],
  ] as const satisfies readonly (readonly [BulkAction, BulkFields])[];

  it('takes a full group from a Member, with its record', async () => {
    for (const [i, [action, fields]] of changes.entries()) {
      await assertSucceeds(
        setDoc(
          doc(as('bob'), `people/bob/bulkChanges/f${i}`),
          buildBulkChange<unknown>({ action, expected: BULK_BATCH }, serverTimestamp()),
        ),
      );
      await assertSucceeds(group('bob', 'member', action, undefined, undefined, fields));
    }
    const t = await getDoc(doc(as('bob'), 'projects/P/tasks/t99'));
    expect(t.get('priority')).toBe('low');
    expect(t.get('tagIds')).toEqual(['g2', 'g3']);
    expect([t.get('dueAt'), t.get('dueDate')]).toEqual([null, null]);
    // KD-86: the date and the repeat no longer go together.
    expect(t.get('recurrence')).not.toBeNull();
  });

  it('takes them from an assignee outside the project, but not what stops a repeat', async () => {
    for (const [action, fields] of changes) {
      const check = 'due' in fields && fields.due.kind === 'clear' ? assertFails : assertSucceeds;
      await check(group('carol', null, action, undefined, undefined, fields));
    }
  });

  it('is refused from a Viewer', async () => {
    for (const [action, fields] of changes)
      await assertFails(group('vic', 'viewer', action, undefined, undefined, fields));
  });

  it('a Viewer pins and unpins 100 tasks for themselves', async () => {
    const db = as('vic');
    const all = (each: (batch: ReturnType<typeof writeBatch>, id: string) => void) => {
      const batch = writeBatch(db);
      for (const id of ids) each(batch, id);
      return batch.commit();
    };
    const pin = (id: string) => doc(db, `people/vic/pins/${pinId('task', 'P', id)}`);
    await assertSucceeds(
      all((b, id) =>
        b.set(pin(id), buildPin({ kind: 'task', projectId: 'P', taskId: id, order: 'a1' })),
      ),
    );
    await assertSucceeds(all((b, id) => b.delete(pin(id))));
  });
});

describe('bulkId', () => {
  it('is a short string', async () => {
    const ref = doc(as('bob'), 'projects/P/tasks/t0');
    const edit = { title: 'x', lastModifiedBy: 'bob', updatedAt: serverTimestamp() };
    await assertSucceeds(updateDoc(ref, { ...edit, bulkId: 'b2' }));
    await assertFails(updateDoc(ref, { ...edit, bulkId: 7 }));
    await assertFails(updateDoc(ref, { ...edit, bulkId: 'x'.repeat(101) }));
  });
});

describe('people/{pid}/bulkChanges', () => {
  const record = (o: Record<string, unknown> = {}) => ({
    ...buildBulkChange<unknown>({ action: 'complete', expected: 5000 }, serverTimestamp()),
    ...o,
  });

  it('is created by its owner, with checked fields', async () => {
    const mine = (id: string) => doc(as('alice'), `people/alice/bulkChanges/${id}`);
    await assertSucceeds(setDoc(mine('n1'), record()));
    await assertFails(setDoc(mine('n2'), record({ expected: 0 })));
    await assertFails(setDoc(mine('n2'), record({ action: 'delete everything' })));
    await assertFails(setDoc(mine('n2'), record({ state: 'sent' })));
    await assertFails(setDoc(mine('n2'), record({ sentCount: 3 })));
    await assertFails(setDoc(mine('x'.repeat(101)), record()));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/bulkChanges/n3'), record()));
  });

  it('only lets the expected number go down', async () => {
    const ref = doc(as('alice'), 'people/alice/bulkChanges/b0');
    const at = { updatedAt: serverTimestamp() };
    await assertFails(updateDoc(ref, { expected: 301, ...at }));
    await assertFails(updateDoc(ref, { expected: -1, ...at }));
    await assertFails(updateDoc(ref, { state: 'sent', ...at }));
    await assertSucceeds(updateDoc(ref, { expected: 200, ...at }));
    await assertSucceeds(updateDoc(ref, { expected: 0, ...at }));
    await assertFails(deleteDoc(ref));
  });

  it('is read by its owner only; its parts by no one', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/bulkChanges/b0')));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/bulkChanges/b0')));
    const part = 'people/alice/bulkChanges/b0/parts/P~t0';
    await assertFails(getDoc(doc(as('alice'), part)));
    await assertFails(setDoc(doc(as('alice'), part), { events: [] }));
  });

  it('shows the tasks of an Inbox row to its owner, read-only', async () => {
    const page = 'people/alice/inbox/row/taskPages/00000';
    await assertSucceeds(getDoc(doc(as('alice'), page)));
    await assertFails(getDoc(doc(as('bob'), page)));
    await assertFails(setDoc(doc(as('alice'), page), { index: 0, tasks: [] }));
  });
});
