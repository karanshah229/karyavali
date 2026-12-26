/**
 * KD-77: someone assigned to a task sees all its subtasks, at every level (`inheritedIds`), and can
 * do nothing more with them. Every role on every path, what the app may write, and the limits of
 * 1,000 expressions and 100 tasks per save.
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
  doc,
  getDoc,
  getDocs,
  orderBy,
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
  BULK_BATCH,
  buildNewComment,
  buildNewTask,
  buildRelation,
  buildTaskCopy,
  bulkPatch,
  completeTask,
  defaultColumns,
  editTask,
  moveTask,
  replaceServerTime,
  setChecklistItemDone,
  softDeleteTask,
  unassignMe,
  type BulkItem,
} from '@karyavali/shared';

let env: RulesTestEnvironment;
const columns = defaultColumns();
const project = { columns };
const ts = serverTimestamp();
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:28080').split(':');
const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

/**
 * P: alice owner, bob member, vera viewer. Outside the project: carol is assigned to R, dave only to
 * S (below R), erin to nothing. R > S > G, and O next to R.
 */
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
  checklist: [{ id: 'i1', text: 'Call', done: false }],
  lastModifiedBy: 'bob',
  ...o,
});
const R = task({ assigneeIds: ['carol'], responsibleIds: ['carol'] });
const S = task({
  assigneeIds: ['dave'],
  responsibleIds: ['dave'],
  parentId: 'R',
  ancestorIds: ['R'],
  inheritedIds: ['carol'],
});
const G = task({ parentId: 'S', ancestorIds: ['R', 'S'], inheritedIds: ['carol', 'dave'] });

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

const seed = (fn: (db: Firestore, set: (path: string, data: object) => void) => void) =>
  env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore() as unknown as Firestore;
    const batch = writeBatch(db);
    fn(db, (path, data) => batch.set(doc(db, path), data));
    await batch.commit();
  });

beforeEach(async () => {
  await env.clearFirestore();
  await seed((_db, set) => {
    const people = { P: ['alice', 'bob', 'vera'], H: ['carol'] };
    for (const [id, memberIds] of Object.entries(people)) {
      set(`projects/${id}`, {
        name: id,
        key: 'HOME',
        ownerId: memberIds[0],
        memberIds,
        columns,
        tags: {},
        archived: false,
      });
      memberIds.forEach((pid, i) => {
        set(`projects/${id}/members/${pid}`, {
          role: ['owner', 'member', 'viewer'][i],
          state: 'active',
        });
      });
    }
    set('projects/H/tasks/mine', task({ creatorId: 'carol' }));
    for (const [id, data] of Object.entries({ R, S, G, O: task() })) {
      const path = `projects/P/tasks/${id}`;
      set(path, data);
      set(`${path}/comments/c1`, { authorId: 'bob', body: 'Hi', deletedAt: null, reactions: {} });
      set(`${path}/audit/e1`, { type: 'task_created' });
      set(`${path}/attachments/a1`, { uploaderId: 'bob', deletedAt: null });
      set(`${path}/links/P__x`, { type: 'relates_to', deletedAt: null });
      set(`${path}/timeLogs/l1`, { personId: 'bob', minutes: 5, deletedAt: null });
    }
  });
});

const ref = (pid: string, id: string) => doc(as(pid), `projects/P/tasks/${id}`);
const shared = (pid: string, parentId: string) =>
  getDocs(
    query(
      collection(as(pid), 'projects/P/tasks'),
      where('parentId', '==', parentId),
      where('inheritedIds', 'array-contains', pid),
      where('deletedAt', '==', null),
      orderBy('order'),
    ),
  );

describe('reading', () => {
  const sees: Record<string, string[]> = {
    alice: ['R', 'S', 'G', 'O'],
    bob: ['R', 'S', 'G', 'O'],
    vera: ['R', 'S', 'G', 'O'],
    carol: ['R', 'S', 'G'],
    dave: ['S', 'G'],
    erin: [],
  };
  for (const [pid, visible] of Object.entries(sees))
    it(`${pid} sees ${visible.join(', ') || 'nothing'}, with everything on the task`, async () => {
      for (const id of ['R', 'S', 'G', 'O']) {
        const check = visible.includes(id) ? assertSucceeds : assertFails;
        await check(getDoc(ref(pid, id)));
        for (const sub of ['comments', 'audit', 'attachments', 'links', 'timeLogs'])
          await check(getDocs(collection(as(pid), `projects/P/tasks/${id}/${sub}`)));
      }
    });

  it('lists the subtasks shared through a parent, level by level', async () => {
    const ids = async (pid: string, parent: string) =>
      (await assertSucceeds(shared(pid, parent))).docs.map((d) => d.id);
    expect(await ids('carol', 'R')).toEqual(['S']);
    expect(await ids('carol', 'S')).toEqual(['G']);
    expect(await ids('dave', 'S')).toEqual(['G']);
    expect(await ids('erin', 'R')).toEqual([]);
  });

  it('never as somebody else, without the condition, or across projects', async () => {
    const db = as('carol');
    const tasks = collection(db, 'projects/P/tasks');
    await assertFails(getDocs(query(tasks, where('parentId', '==', 'R'))));
    await assertFails(getDocs(query(tasks, where('inheritedIds', 'array-contains', 'dave'))));
    await assertFails(
      getDocs(
        query(collectionGroup(db, 'tasks'), where('inheritedIds', 'array-contains', 'carol')),
      ),
    );
  });

  it('KD-79: a project gives its tasks by person, and nothing else', async () => {
    const list = (pid: string, field: string, whose = pid) =>
      getDocs(
        query(
          collection(as(pid), 'projects/P/tasks'),
          where(field, 'array-contains', whose),
          where('archived', '==', false),
          where('deletedAt', '==', null),
        ),
      );
    const ids = async (pid: string, field: string) =>
      (await assertSucceeds(list(pid, field))).docs.map((d) => d.id).sort();
    expect(await ids('carol', 'assigneeIds')).toEqual(['R']);
    expect(await ids('carol', 'inheritedIds')).toEqual(['G', 'S']);
    expect(await ids('dave', 'assigneeIds')).toEqual(['S']);
    expect(await ids('dave', 'inheritedIds')).toEqual(['G']);
    // Without a task there: an empty answer, not somebody else's.
    expect(await ids('erin', 'assigneeIds')).toEqual([]);
    expect(await ids('erin', 'inheritedIds')).toEqual([]);
    for (const field of ['assigneeIds', 'inheritedIds'])
      await assertFails(list('erin', field, 'carol'));
  });

  it('app 0.7.0 still gets its own list', async () => {
    const mine = await assertSucceeds(
      getDocs(
        query(
          collection(as('dave'), 'projects/P/tasks'),
          where('parentId', '==', 'R'),
          where('assigneeIds', 'array-contains', 'dave'),
          where('deletedAt', '==', null),
          orderBy('order'),
        ),
      ),
    );
    expect(mine.docs.map((d) => d.id)).toEqual(['S']);
  });

  it('the project, its people and its other tasks stay closed', async () => {
    const db = as('carol');
    await assertFails(getDoc(doc(db, 'projects/P')));
    await assertFails(getDocs(collection(db, 'projects/P/members')));
    await assertFails(getDocs(collection(db, 'projects/P/audit')));
    await assertFails(getDocs(collection(db, 'projects/P/tasks')));
  });

  it('ends when the server takes the person out of the list', async () => {
    await seed((_db, set) => {
      set('projects/P/tasks/S', { ...S, inheritedIds: [] });
      set('projects/P/tasks/G', { ...G, inheritedIds: ['dave'] });
    });
    await assertFails(getDoc(ref('carol', 'S')));
    await assertFails(getDoc(ref('carol', 'G')));
    await assertSucceeds(getDoc(ref('dave', 'G')));
  });
});

describe('seeing a subtask gives no right to change it', () => {
  const item = { ...S, id: 'S' } as never;
  const patches: Record<string, () => object> = {
    status: () =>
      moveTask<unknown>(
        { project, task: item, columnId: 'doing', order: 'a1', actorId: 'carol' },
        ts,
      ),
    complete: () =>
      completeTask<unknown>({ project, task: item, order: 'a1', actorId: 'carol' }, ts),
    checklist: () => setChecklistItemDone(S as never, 'i1', true, 'carol', ts),
    title: () => editTask('carol', { title: 'Mine' }, ts),
    delete: () => softDeleteTask('carol', ts),
    'inherited list': () => ({ inheritedIds: [], lastModifiedBy: 'carol', updatedAt: ts }),
    'join the assignees': () => ({
      assigneeIds: ['dave', 'carol'],
      responsibleIds: ['dave', 'carol'],
      lastModifiedBy: 'carol',
      updatedAt: ts,
    }),
  };
  for (const [name, patch] of Object.entries(patches))
    it(`refused: ${name}`, async () => {
      await assertFails(updateDoc(ref('carol', 'S'), patch() as Record<string, never>));
    });

  it('refused: comment, attach in a comment, log time, react', async () => {
    const base = 'projects/P/tasks/S';
    const db = as('carol');
    await assertFails(
      setDoc(
        doc(db, `${base}/comments/n`),
        buildNewComment<unknown>({ authorId: 'carol', body: 'Hi' }, ts) as object,
      ),
    );
    await assertFails(
      updateDoc(doc(db, `${base}/comments/c1`), {
        'reactions.carol': ['heart'],
        lastModifiedBy: 'carol',
        updatedAt: ts,
      }),
    );
    await assertFails(
      setDoc(doc(db, `${base}/attachments/n`), {
        uploaderId: 'carol',
        name: 'a.png',
        mime: 'image/png',
        size: 5,
        storagePath: 'attachments/P/S/n/file',
        commentId: 'c1',
        createdAt: ts,
        deletedAt: null,
        lastModifiedBy: 'carol',
      }),
    );
    await assertFails(
      setDoc(doc(db, `${base}/timeLogs/n`), {
        personId: 'carol',
        minutes: 5,
        workDate: '2026-12-25',
        createdAt: ts,
        deletedAt: null,
        lastModifiedBy: 'carol',
      }),
    );
  });

  it('the task that is assigned keeps its rights: status and "Unassign me"', async () => {
    const mine = { ...R, id: 'R' } as never;
    await assertSucceeds(
      updateDoc(
        ref('carol', 'R'),
        moveTask<unknown>(
          { project, task: mine, columnId: 'doing', order: 'a1', actorId: 'carol' },
          ts,
        ) as object,
      ),
    );
    await assertSucceeds(updateDoc(ref('carol', 'R'), unassignMe(mine, 'carol', ts) as object));
  });

  it('refused: a Linked task or a relation from another project; a copy is only reading', async () => {
    const db = as('carol');
    const link = (id: string) => ({
      ...task({ creatorId: 'carol', responsibleIds: [], checklist: [], lastModifiedBy: 'carol' }),
      kind: 'mirror',
      source: { projectId: 'P', taskId: id },
      linkState: 'live',
      snapshot: { title: 'Task', statusCategory: 'open' },
    });
    await assertFails(setDoc(doc(db, 'projects/H/tasks/mirror_P__S'), link('S')));
    await assertSucceeds(setDoc(doc(db, 'projects/H/tasks/mirror_P__R'), link('R')));
    const relate = (id: string) =>
      setDoc(
        doc(db, `projects/H/tasks/mine/links/P__${id}`),
        buildRelation<unknown>(
          {
            projectId: 'H',
            taskId: 'mine',
            type: 'relates_to',
            otherProjectId: 'P',
            otherTaskId: id,
            actorId: 'carol',
          },
          ts,
        ).relation as object,
      );
    await assertFails(relate('S'));
    await assertSucceeds(relate('R'));
    const copy = (id: string) => ({
      ...task({ creatorId: 'carol', responsibleIds: ['carol'], lastModifiedBy: 'carol' }),
      copyOf: { projectId: 'P', taskId: id },
    });
    await assertSucceeds(setDoc(doc(db, 'projects/H/tasks/copy1'), copy('S')));
    await assertFails(setDoc(doc(db, 'projects/H/tasks/copy2'), copy('O')));
  });
});

describe('creating a subtask', () => {
  const create = (pid: string, id: string, o: Record<string, unknown>, parentId = 'S') =>
    setDoc(ref(pid, id), {
      ...task({
        creatorId: pid,
        lastModifiedBy: pid,
        responsibleIds: [pid],
        parentId,
        ancestorIds: ['R', 'S'],
      }),
      ...o,
    });

  it('takes the list the app works out, on every level', async () => {
    const below = (parent: typeof S, id: string) =>
      buildNewTask<unknown>(
        {
          project,
          title: 'New',
          columnId: 'todo',
          order: 'a5',
          creatorId: 'bob',
          parent: { ...parent, id },
        },
        ts,
      );
    const g2 = below(S, 'S');
    expect(g2.inheritedIds).toEqual(['carol', 'dave']);
    await assertSucceeds(setDoc(ref('bob', 'g2'), g2 as object));
    await assertSucceeds(setDoc(ref('bob', 's2'), below(R, 'R') as object));
    expect((await shared('carol', 'S')).docs.map((d) => d.id)).toEqual(['G', 'g2']);
  });

  it('takes a subtask without the list (app 0.7.0)', async () => {
    await assertSucceeds(create('bob', 'n1', {}));
  });

  it('takes an older or shorter list, so a new subtask is never lost to it', async () => {
    await assertSucceeds(create('bob', 'n1', { inheritedIds: [] }));
    await assertSucceeds(create('bob', 'n2', { inheritedIds: ['carol'] }));
    // vera was assigned above it a moment ago; as a Viewer she sees every task anyway.
    await assertSucceeds(create('bob', 'n3', { inheritedIds: ['carol', 'vera'] }));
  });

  it('refuses people who are not above it, a list without a parent, and wrong shapes', async () => {
    await assertFails(create('bob', 'n1', { inheritedIds: ['carol', 'erin'] }));
    await assertFails(create('bob', 'n1', { inheritedIds: ['dave'] }, 'R'));
    await assertFails(create('bob', 'n1', { inheritedIds: 'carol' }));
    await assertFails(
      create('bob', 'n1', { parentId: null, ancestorIds: [], inheritedIds: ['carol'] }),
    );
    await assertSucceeds(
      create('bob', 'n1', { parentId: null, ancestorIds: [], inheritedIds: [] }),
    );
  });

  it('refuses a Viewer and the assignees outside the project', async () => {
    for (const pid of ['vera', 'carol', 'dave', 'erin'])
      await assertFails(create(pid, `n-${pid}`, {}));
  });

  it('nobody changes the list afterwards; a Member may still edit and move the subtask', async () => {
    const at = { lastModifiedBy: 'bob', updatedAt: ts };
    for (const inheritedIds of [[], ['carol', 'erin'], ['bob']])
      await assertFails(updateDoc(ref('bob', 'S'), { inheritedIds, ...at }));
    await assertSucceeds(updateDoc(ref('bob', 'S'), { title: 'New title', ...at }));
    await assertSucceeds(updateDoc(ref('bob', 'S'), { parentId: 'O', ancestorIds: ['O'], ...at }));
  });
});

describe('limits: 1,000 expressions and 100 tasks in one save', () => {
  const many = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
  /** As full as a task gets, with 50 people on it and 100 above it. */
  const full = (o: Record<string, unknown> = {}) => ({
    ...task({
      title: 'x'.repeat(500),
      description: 'n'.repeat(5000),
      priority: 'high',
      tagIds: many(50, 'tag'),
      assigneeIds: ['bob', 'dave', 'vera', ...many(47, 'on')],
      responsibleIds: ['bob', 'dave', 'vera', ...many(47, 'on')],
      parentId: 'big',
      ancestorIds: ['top', 'big'],
      checklist: many(200, 'c').map((id) => ({ id, text: 'Item', done: false })),
      fields: Object.fromEntries(many(10, 'f').map((f) => [f, 1])),
      dueDate: '2026-12-31',
      startDate: '2026-12-30',
      recurrence: {
        freq: 'weekly',
        interval: 1,
        byWeekday: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        monthMode: 'day',
        ends: { type: 'after', count: 5 },
        basis: 'due',
        tz: 'Asia/Kolkata',
        anchor: { day: 28 },
        seriesId: 's',
        index: 0,
      },
      inheritedIds: [...many(50, 'big'), ...many(50, 'top')],
    }),
    ...o,
  });
  const ids = many(BULK_BATCH, 't');

  beforeEach(async () => {
    await seed((_db, set) => {
      const people = { assigneeIds: many(50, 'big'), inheritedIds: many(50, 'top') };
      set('projects/P/tasks/big', full({ parentId: 'top', ancestorIds: ['top'], ...people }));
    });
    for (const part of [ids.slice(0, 50), ids.slice(50)])
      await seed((_db, set) => {
        for (const id of part) set(`projects/P/tasks/${id}`, full());
      });
  });

  it('creates 100 full subtasks in one save', async () => {
    const db = as('bob');
    const batch = writeBatch(db);
    for (const id of ids)
      batch.set(doc(db, `projects/P/tasks/new-${id}`), full({ createdAt: ts, updatedAt: ts }));
    await assertSucceeds(batch.commit());
  });

  const patch = (pid: string, action: 'status' | 'complete' | 'unassign_me' | 'delete') => {
    const db = as(pid);
    const batch = writeBatch(db);
    for (const id of ids)
      batch.update(
        doc(db, `projects/P/tasks/${id}`),
        bulkPatch<unknown>(
          action,
          {
            task: { ...full(), id, projectId: 'P' } as unknown as BulkItem['task'],
            role: pid === 'bob' ? 'member' : pid === 'vera' ? 'viewer' : null,
            project: { columns },
          },
          {
            pid,
            bulkId: 'b1',
            order: 'a1',
            columnId: 'doing',
            lists: {
              add: () => [],
              remove: (l) => full().assigneeIds.filter((x) => !l.includes(x)),
            },
          },
          ts,
        ),
      );
    return batch.commit();
  };

  it('changes 100 full subtasks as a Member, and as an assignee outside the project', async () => {
    await assertSucceeds(patch('bob', 'status'));
    await assertSucceeds(patch('dave', 'unassign_me'));
    await assertSucceeds(patch('bob', 'delete'));
  });

  // With both days and a weekly repeat that ends after some times: too many expressions for
  // someone who can't edit, until validTask() read each field once.
  for (const [pid, who] of [
    ['dave', 'outside the project'],
    ['vera', 'who is a Viewer'],
  ] as const)
    it(`changes the status of 100 of them, and completes them, as an assignee ${who}`, async () => {
      await assertSucceeds(patch(pid, 'status'));
      await assertSucceeds(patch(pid, 'complete'));
    });

  it('an assignee outside the project still changes nothing else, nor a broken repeat', async () => {
    const mine = doc(as('dave'), 'projects/P/tasks/t0');
    const stamp = { lastModifiedBy: 'dave', updatedAt: ts };
    const { recurrence } = full() as unknown as { recurrence: object };
    for (const change of [
      { title: 'New' },
      { dueDate: '2027-01-01' },
      { recurrence: { ...recurrence, interval: 2 } },
      { completion: { mode: 'any', doneBy: { bob: ts } } },
      { completion: { mode: 'all', doneBy: {} } },
      { statusCategory: 'x' },
    ])
      await assertFails(updateDoc(mine, { ...stamp, ...change }));
    await seed((_db, set) => {
      set('projects/P/tasks/t0', full({ recurrence: { ...recurrence, ends: { type: 'after' } } }));
    });
    await assertFails(
      updateDoc(mine, { ...stamp, columnId: 'doing', statusCategory: 'in_progress' }),
    );
  });

  it('refuses the same from someone who only sees them', async () => {
    await assertFails(patch('big0', 'complete'));
    await assertFails(patch('big0', 'status'));
  });

  it('saves a copy of a full task that repeats', async () => {
    const task = {
      ...full({ creatorId: 'bob', parentId: null, ancestorIds: [] }),
      copyOf: { projectId: 'P', taskId: 'big' },
      createdAt: ts,
      updatedAt: ts,
    };
    delete (task as { inheritedIds?: string[] }).inheritedIds;
    await assertSucceeds(setDoc(doc(as('bob'), 'projects/P/tasks/copy'), task));
  });

  it('saves a copy with 200 subtasks on two levels, everyone above them included', async () => {
    const db = as('bob');
    const from = (id: string, parentId: string | null) =>
      ({ ...full({ parentId, recurrence: null, checklist: [] }), id }) as never;
    const copy = buildTaskCopy<unknown>(
      {
        original: { projectId: 'P', taskId: 'big', task: from('big', null), tags: {} },
        target: { projectId: 'P', columns, tags: {} },
        title: 'Copy',
        includeSubtasks: true,
        includeChecklist: false,
        includeAssignees: true,
        subtasks: [
          ...many(100, 'a').map((id) => ({ id, task: from(id, 'big') })),
          ...many(100, 'b').map((id, i) => ({ id, task: from(id, `a${i % 15}`) })),
        ],
        newId: () => doc(collection(db, 'x')).id,
        actorId: 'bob',
        order: 'a0',
      },
      ts,
    );
    expect(copy.subtasks.every((s) => s.task.inheritedIds?.length === 50)).toBe(true);
    const batch = writeBatch(db);
    for (const t of [copy.root, ...copy.subtasks])
      batch.set(doc(db, `projects/P/tasks/${t.id}`), replaceServerTime(t.task, ts) as object);
    await assertSucceeds(batch.commit());
  });
});
