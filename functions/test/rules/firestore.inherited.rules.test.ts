/**
 * KD-77: someone assigned to a task sees all its subtasks, at every level (`inheritedIds`), and
 * edits the task and them. Every role on every path, what the app may write, and the limits of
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
  type BulkAction,
  completeTask,
  defaultColumns,
  editTask,
  moveTask,
  replaceServerTime,
  setAssignees,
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

/**
 * What an assignee may do on the task and on its subtasks (RFC KD-77, section 3). carol: assigned
 * to R, so also S and G. dave: assigned to S. vera: a Viewer, made an assignee of R here.
 */
describe('editing: assigned to the task or to a task above it', () => {
  const stamp = (pid: string) => ({ lastModifiedBy: pid, updatedAt: ts });
  const day = new Date('2026-12-31T00:00:00Z');
  const item = { ...S, id: 'S' };
  const allowed: Record<string, (pid: string) => object> = {
    status: (pid) =>
      moveTask<unknown>(
        { project, task: item as never, columnId: 'doing', order: 'a1', actorId: pid },
        ts,
      ),
    'their own part': (pid) =>
      completeTask<unknown>({ project, task: item as never, order: 'a1', actorId: pid }, ts),
    'ticking the checklist': (pid) => setChecklistItemDone(S as never, 'i1', true, pid, ts),
    title: (pid) => editTask(pid, { title: 'New' }, ts),
    notes: (pid) => editTask(pid, { description: 'New' }, ts),
    'due date': (pid) => editTask<unknown>(pid, { dueAt: day, dueDate: '2026-12-31' }, ts),
    'start date': (pid) => editTask<unknown>(pid, { startAt: day, startDate: '2026-12-31' }, ts),
    'no due date': (pid) => editTask<unknown>(pid, { dueAt: null }, ts),
    priority: (pid) => editTask(pid, { priority: 'high' }, ts),
    tags: (pid) => editTask(pid, { tagIds: ['g1'] }, ts),
    'checklist items': (pid) => ({ checklist: [], ...stamp(pid) }),
    assignees: (pid) => setAssignees<unknown>(item, ['dave', 'erin'], pid, ts),
    'nobody assigned': (pid) => setAssignees<unknown>(item, [], pid, ts),
    archive: (pid) => ({ archived: true, ...stamp(pid) }),
    delete: (pid) => softDeleteTask(pid, ts),
  };
  const refused: Record<string, (pid: string) => object> = {
    'the people above': (pid) => ({ inheritedIds: ['carol', 'dave', 'erin'], ...stamp(pid) }),
    'another parent': (pid) => ({ parentId: 'O', ancestorIds: ['O'], ...stamp(pid) }),
    'to the top': (pid) => ({ parentId: null, ancestorIds: [], ...stamp(pid) }),
    'the task numbers above': (pid) => ({ ancestorIds: ['O'], ...stamp(pid) }),
    'moved elsewhere': (pid) => ({ movedTo: { projectId: 'H', taskId: 'x' }, ...stamp(pid) }),
    creator: (pid) => ({ creatorId: pid, ...stamp(pid) }),
    kind: (pid) => ({ kind: 'mirror', ...stamp(pid) }),
    repeat: (pid) => ({ recurrence: { freq: 'daily' }, ...stamp(pid) }),
    'custom fields': (pid) => ({ fields: { f1: 1 }, ...stamp(pid) }),
    cover: (pid) => ({ coverAttachmentId: 'a1', ...stamp(pid) }),
    'relation counts': (pid) => ({ openBlockerCount: 0, ...stamp(pid) }),
    'responsible without being assigned': (pid) => ({
      responsibleIds: ['dave', 'erin'],
      ...stamp(pid),
    }),
    'assigned without being responsible': (pid) => ({ assigneeIds: ['erin'], ...stamp(pid) }),
    'Everyone completes': (pid) => ({ completion: { mode: 'all', doneBy: {} }, ...stamp(pid) }),
    'the part of somebody else': (pid) => ({
      completion: { mode: 'any', doneBy: { bob: ts } },
      ...stamp(pid),
    }),
    'a wrong value': (pid) => ({ priority: 'max', ...stamp(pid) }),
    'a delete in the past': (pid) => ({ deletedAt: day, ...stamp(pid) }),
    'deleted with another task': (pid) => ({
      deletedAt: ts,
      deletedWith: 'R',
      ...stamp(pid),
    }),
    'in the name of somebody else': () => ({ title: 'New', ...stamp('bob') }),
  };
  const change = (pid: string, id: string, patch: object) =>
    updateDoc(ref(pid, id), patch as Record<string, never>);
  const put = (id: string, data: object) =>
    seed((_db, set) => {
      set(`projects/P/tasks/${id}`, data);
    });
  /** vera, a Viewer, is assigned to R (and so above S). */
  const assignVera = async () => {
    await put('R', { ...R, assigneeIds: ['carol', 'vera'], responsibleIds: ['carol', 'vera'] });
    await put('S', { ...S, inheritedIds: ['carol', 'vera'] });
  };

  for (const [name, patch] of Object.entries(allowed))
    it(`allowed: ${name}`, async () => {
      await assignVera();
      for (const pid of ['carol', 'dave', 'vera', 'bob', 'alice']) {
        await put('S', { ...S, inheritedIds: ['carol', 'vera'] });
        await assertSucceeds(change(pid, 'S', patch(pid)));
      }
      await put('S', S);
      // A Viewer who is not assigned, and a stranger.
      for (const pid of ['vera', 'erin']) await assertFails(change(pid, 'S', patch(pid)));
      // dave is assigned below R, not to it; O is another task of the project.
      await assertFails(change('dave', 'R', patch('dave')));
      await assertFails(change('carol', 'O', patch('carol')));
    });

  for (const [name, patch] of Object.entries(refused))
    it(`refused: ${name}`, async () => {
      await assignVera();
      for (const pid of ['carol', 'dave', 'vera', 'erin'])
        await assertFails(change(pid, 'S', patch(pid)));
    });

  it('the same on the task they were given, also deleting it', async () => {
    await assertSucceeds(change('carol', 'R', editTask('carol', { title: 'New' }, ts)));
    await assertSucceeds(
      change('carol', 'R', setAssignees<unknown>(R, ['carol', 'erin'], 'carol', ts)),
    );
    await assertSucceeds(getDoc(ref('erin', 'R')));
    await assertFails(getDoc(ref('erin', 'O')));
    await assertSucceeds(change('carol', 'R', { archived: true, ...stamp('carol') }));
    await assertSucceeds(change('carol', 'R', softDeleteTask('carol', ts)));
  });

  it('nothing after being unassigned', async () => {
    await assertSucceeds(change('carol', 'R', unassignMe(R, 'carol', ts)));
    await assertFails(change('carol', 'R', editTask('carol', { title: 'New' }, ts)));
    // The server then takes them out of the list below it.
    await put('S', { ...S, inheritedIds: [] });
    for (const patch of Object.values(allowed))
      await assertFails(change('carol', 'S', patch('carol')));
  });

  it('archived: unarchive or delete only; deleted: nothing, restoring is for Members', async () => {
    await put('S', { ...S, archived: true });
    await assertFails(change('carol', 'S', editTask('carol', { title: 'New' }, ts)));
    await assertFails(change('carol', 'S', { archived: true, title: 'New', ...stamp('carol') }));
    await assertSucceeds(change('carol', 'S', { archived: false, ...stamp('carol') }));
    await put('S', { ...S, archived: true });
    await assertSucceeds(change('carol', 'S', softDeleteTask('carol', ts)));
    const back = { deletedAt: null, deletedWith: null };
    for (const pid of ['carol', 'dave'])
      await assertFails(change(pid, 'S', { ...back, ...stamp(pid) }));
    await assertFails(change('carol', 'S', editTask('carol', { title: 'New' }, ts)));
    await assertSucceeds(change('bob', 'S', { ...back, ...stamp('bob') }));
  });

  it('a repeating task: its due date moves, but is not removed', async () => {
    const recurrence = {
      freq: 'daily',
      interval: 1,
      byWeekday: [],
      monthMode: 'day',
      ends: { type: 'never' },
      basis: 'due',
      tz: 'Asia/Kolkata',
      anchor: { day: 28 },
      seriesId: 's',
      index: 0,
    };
    await put('S', { ...S, recurrence, dueAt: day, dueDate: '2026-12-31' });
    const due = (dueAt: Date | null, dueDate: string | null, pid = 'carol') => ({
      dueAt,
      dueDate,
      dueHasTime: false,
      ...stamp(pid),
    });
    await assertSucceeds(change('carol', 'S', due(new Date('2027-01-01'), '2027-01-01')));
    await assertFails(change('carol', 'S', due(null, null)));
    await assertFails(change('carol', 'S', { ...due(null, null), recurrence: null }));
    await assertSucceeds(change('bob', 'S', { ...due(null, null, 'bob'), recurrence: null }));
  });

  it('nothing in an archived project, on a moved task or a Linked task', async () => {
    const title = editTask('carol', { title: 'New' }, ts);
    await put('S', { ...S, movedTo: { projectId: 'H', taskId: 'x' } });
    await assertFails(change('carol', 'S', title));
    await put('S', { ...S, kind: 'mirror' });
    await assertFails(change('carol', 'S', title));
    await put('S', S);
    await env.withSecurityRulesDisabled((c) =>
      updateDoc(doc(c.firestore() as unknown as Firestore, 'projects/P'), { archived: true }),
    );
    await assertFails(change('carol', 'S', title));
  });

  it('comments, reacts and attaches in a comment on subtasks; logs time only when assigned', async () => {
    const base = 'projects/P/tasks/S';
    const comment = (pid: string) =>
      setDoc(
        doc(as(pid), `${base}/comments/n-${pid}`),
        buildNewComment<unknown>({ authorId: pid, body: 'Hi' }, ts) as object,
      );
    const react = (pid: string) =>
      updateDoc(doc(as(pid), `${base}/comments/c1`), {
        [`reactions.${pid}`]: ['heart'],
        ...stamp(pid),
      });
    const attach = (pid: string, commentId: string | null) =>
      setDoc(doc(as(pid), `${base}/attachments/n-${pid}`), {
        uploaderId: pid,
        name: 'a.png',
        mime: 'image/png',
        size: 5,
        storagePath: `attachments/P/S/n-${pid}/file`,
        commentId,
        createdAt: ts,
        deletedAt: null,
        lastModifiedBy: pid,
      });
    for (const pid of ['carol', 'dave']) {
      await assertSucceeds(comment(pid));
      await assertSucceeds(react(pid));
      await assertFails(attach(pid, null));
      await assertSucceeds(attach(pid, 'c1'));
    }
    for (const pid of ['vera', 'erin']) {
      await assertFails(comment(pid));
      await assertFails(react(pid));
      await assertFails(attach(pid, 'c1'));
    }
    const log = (pid: string) =>
      setDoc(doc(as(pid), `${base}/timeLogs/n-${pid}`), {
        personId: pid,
        minutes: 5,
        workDate: '2026-12-25',
        createdAt: ts,
        deletedAt: null,
        lastModifiedBy: pid,
      });
    await assertSucceeds(log('dave'));
    await assertFails(log('carol'));
  });

  it('adds no relation', async () => {
    const relation = buildRelation<unknown>(
      {
        projectId: 'P',
        taskId: 'S',
        type: 'relates_to',
        otherProjectId: 'P',
        otherTaskId: 'R',
        actorId: 'carol',
      },
      ts,
    ).relation as object;
    await assertFails(setDoc(doc(as('carol'), 'projects/P/tasks/S/links/P__R'), relation));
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

  it('takes a plain subtask from someone assigned above it, on every level', async () => {
    for (const pid of ['carol', 'dave']) {
      await assertSucceeds(create(pid, `n1-${pid}`, {}));
      await assertSucceeds(create(pid, `n2-${pid}`, { inheritedIds: [pid] }));
      await assertSucceeds(create(pid, `n3-${pid}`, { inheritedIds: ['carol', 'dave'] }));
      await assertSucceeds(getDoc(ref(pid, `n3-${pid}`)));
    }
    await assertSucceeds(create('carol', 'n4', { parentId: 'R', ancestorIds: ['R'] }));
    // One below the new one, once the list names them (the app writes at least their own name).
    const below = { parentId: 'n3-carol', ancestorIds: ['R', 'S', 'n3-carol'] };
    await assertSucceeds(create('carol', 'n5', below));
    // Someone may be assigned at once.
    await assertSucceeds(
      create('carol', 'n6', { assigneeIds: ['erin'], responsibleIds: ['erin'] }),
    );
  });

  it('takes one from an assigned Viewer', async () => {
    await assertFails(create('vera', 'n1', {}));
    await seed((_db, set) => {
      set('projects/P/tasks/S', { ...S, inheritedIds: ['carol', 'vera'] });
    });
    await assertSucceeds(create('vera', 'n1', { inheritedIds: ['vera'] }));
  });

  it('refuses it from a stranger, on other tasks, and at the top of the project', async () => {
    await assertFails(create('erin', 'n1', {}));
    await assertFails(create('dave', 'n1', { parentId: 'R', ancestorIds: ['R'] }));
    await assertFails(create('carol', 'n1', { parentId: 'O', ancestorIds: ['O'] }));
    await assertFails(create('carol', 'n1', { parentId: null, ancestorIds: [] }));
    await assertFails(create('carol', 'n1', { parentId: 'nope', ancestorIds: ['nope'] }));
    // Its own parent, or two that are each other's parent.
    await assertFails(create('erin', 'n1', { parentId: 'n1', assigneeIds: ['erin'] }));
    const db = as('erin');
    const batch = writeBatch(db);
    for (const [id, parentId] of [
      ['x', 'y'],
      ['y', 'x'],
    ])
      batch.set(doc(db, `projects/P/tasks/${id}`), {
        ...task({ creatorId: 'erin', lastModifiedBy: 'erin' }),
        assigneeIds: ['erin'],
        responsibleIds: ['erin'],
        parentId,
        ancestorIds: [parentId],
      });
    await assertFails(batch.commit());
  });

  it('refuses what is for Owners and Members, and wider access', async () => {
    for (const o of [
      { ancestorIds: ['S'] },
      { ancestorIds: ['O', 'S'] },
      { inheritedIds: ['carol', 'erin'] },
      { responsibleIds: ['carol', 'erin'] },
      { creatorId: 'bob' },
      { recurrence: { freq: 'daily' } },
      { fields: { f1: 1 } },
      { coverAttachmentId: 'a1' },
      { copyOf: { projectId: 'P', taskId: 'S' } },
      { origin: 'template' },
      { kind: 'mirror' },
      { archived: true },
      { deletedAt: ts },
      { completion: { mode: 'any', doneBy: { bob: ts } } },
      { number: 7 },
    ])
      await assertFails(create('carol', 'n1', o));
    await assertSucceeds(create('carol', 'n1', { recurrence: null, fields: {}, copyOf: null }));
  });

  it('refuses it below an archived, deleted, moved or Linked task', async () => {
    for (const o of [
      { archived: true },
      { deletedAt: new Date() },
      { movedTo: { projectId: 'H', taskId: 'x' } },
      { kind: 'mirror' },
    ]) {
      await seed((_db, set) => {
        set('projects/P/tasks/S', { ...S, ...o });
      });
      await assertFails(create('carol', 'n1', {}));
    }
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

  const patch = (pid: string, action: BulkAction, more: object = {}) => {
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
            ...more,
            toTime: (ms: number) => new Date(ms),
            lists: {
              add: (l) => [...full().assigneeIds, ...l],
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

  // KD-77. Someone only assigned above them (big0) has the most to check.
  for (const pid of ['dave', 'vera', 'big0'])
    it(`${pid} changes 100 of them in every way an assignee may`, async () => {
      await assertSucceeds(patch(pid, 'status'));
      await assertSucceeds(patch(pid, 'complete'));
      await assertSucceeds(patch(pid, 'priority', { fields: { priority: 'low' } }));
      await assertSucceeds(
        patch(pid, 'due', { fields: { due: { kind: 'day', day: '2027-01-05', time: '09:00' } } }),
      );
      await assertSucceeds(patch(pid, 'tags', { fields: { tags: { add: [], remove: ['tag1'] } } }));
      await assertSucceeds(patch(pid, 'unassign', { personIds: ['bob'] }));
      await assertSucceeds(patch(pid, 'archive'));
      await assertSucceeds(patch(pid, 'unarchive'));
      await assertSucceeds(patch(pid, 'delete'));
      await assertFails(patch(pid, 'restore'));
      // Ten saves of 100 tasks: more than the usual 30 s on a busy machine.
    }, 120_000);

  it('an assignee creates a full subtask, with 50 people on it and 100 above', async () => {
    const plain = full({ creatorId: 'big0', lastModifiedBy: 'big0', recurrence: null, fields: {} });
    await assertSucceeds(
      setDoc(doc(as('big0'), 'projects/P/tasks/new'), { ...plain, createdAt: ts, updatedAt: ts }),
    );
  });

  it('an assignee outside the project changes nothing else', async () => {
    const mine = doc(as('dave'), 'projects/P/tasks/t0');
    const stamp = { lastModifiedBy: 'dave', updatedAt: ts };
    const { recurrence } = full() as unknown as { recurrence: object };
    for (const change of [
      { dueDate: 'tomorrow' },
      { recurrence: { ...recurrence, interval: 2 } },
      { completion: { mode: 'any', doneBy: { bob: ts } } },
      { completion: { mode: 'all', doneBy: {} } },
      { statusCategory: 'x' },
    ])
      await assertFails(updateDoc(mine, { ...stamp, ...change }));
  });

  it('refuses the same from a stranger', async () => {
    await assertFails(patch('erin', 'complete'));
    await assertFails(patch('erin', 'status'));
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
