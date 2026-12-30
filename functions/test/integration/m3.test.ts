/**
 * M3 end to end on the emulators (auth, firestore, functions, storage,
 * database): Linked tasks (snapshot, category sync, A49 status rows,
 * stop/resume on access and delete, refused and duplicate, remove, project
 * rename, privacy of the original's History, presence access lists), Move to
 * project, Make a copy, time entries, repeats (next task, open subtasks,
 * idempotent, going on without a due date, Linked task follows), the daily summary,
 * floating date-only days, and groups on a number change.
 */
process.env.FIREBASE_DATABASE_EMULATOR_HOST ??= '127.0.0.1:29000';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:29199';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getStorage } from 'firebase-admin/storage';
import {
  buildRecurrence,
  dateOnlyInstantMs,
  defaultColumns,
  digestNextAt,
  mirrorDocId,
  personalProjectId,
  presenceKey,
  presetRule,
  type MoveTaskResult,
} from '@karyavali/shared';
import { runDigest } from '../../src/notify/digest';
import { makeDueRepeats } from '../../src/tasks/recurrence';
import type { PushSender } from '../../src/notify/service';
import {
  cleanup,
  clearFirestore,
  db,
  nextPhone,
  PROJECT_ID,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

const rtdbApp =
  getApps().find((a) => a.name === 'rtdb') ??
  initializeApp(
    {
      projectId: PROJECT_ID,
      databaseURL: `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}?ns=${PROJECT_ID}`,
    },
    'rtdb',
  );
const rtdb = getDatabase(rtdbApp);

let alice: TestUser; // owns P (originals) and P2
let bob: TestUser; // member of P, owns H (holder)
let carol: TestUser; // assigned to T (task-only)
let dave: TestUser; // no access to P

const P = 'm3p';
const P2 = 'm3p2';
const H = 'm3h';
const T = 'm3task';
const M = mirrorDocId(P, T);

type Doc = Record<string, unknown>;
const get = async (path: string): Promise<Doc | null> => (await db.doc(path).get()).data() ?? null;
async function audit(path: string): Promise<Doc[]> {
  const snap = await db.collection(`${path}/audit`).get();
  return snap.docs.map((d) => d.data());
}
async function inbox(pid: string): Promise<Doc[]> {
  return (await db.collection(`people/${pid}/inbox`).get()).docs.map((d) => ({
    id: d.id,
    ...d.data(),
  }));
}
const waitDoc = (path: string, pred: (d: Doc) => boolean, what: string) =>
  waitFor(async () => {
    const d = await get(path);
    return d && pred(d) ? d : null;
  }, what);
const waitAudit = (path: string, pred: (e: Doc) => boolean, what: string) =>
  waitFor(async () => (await audit(path)).find(pred) ?? null, what);
const waitRow = (pid: string, pred: (r: Doc) => boolean, what: string) =>
  waitFor(async () => (await inbox(pid)).find(pred) ?? null, what);

function projectDoc(name: string, key: string, ownerId: string, memberIds: string[], o: Doc = {}) {
  return {
    name,
    key,
    nextNumber: 1,
    ownerId,
    memberIds,
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    color: '#123456',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: ownerId,
    ...o,
  };
}
const member = (role: string, by: string, via = 'invite') => ({
  role,
  state: 'active',
  addedBy: by,
  addedAt: FieldValue.serverTimestamp(),
  via,
});
function taskDoc(by: string, o: Doc = {}) {
  return {
    kind: 'task',
    title: 'Buy router',
    description: '',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    completion: { mode: 'any', doneBy: {} },
    creatorId: by,
    archived: false,
    deletedAt: null,
    parentId: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: by,
    ...o,
  };
}
const edit = (path: string, by: string, o: Doc) =>
  db.doc(path).update({ ...o, lastModifiedBy: by, updatedAt: FieldValue.serverTimestamp() });

function mirrorDoc(by: string, columnId = 'todo', statusCategory = 'open') {
  return {
    kind: 'mirror',
    title: 'stale title',
    description: '',
    columnId,
    statusCategory,
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: [],
    responsibleIds: [],
    completion: { mode: 'any', doneBy: {} },
    creatorId: by,
    dueAt: null,
    archived: false,
    deletedAt: null,
    parentId: null,
    ancestorIds: [],
    checklist: [],
    source: { projectId: P, taskId: T },
    linkState: 'live',
    snapshot: { title: 'stale title', statusCategory: 'open', statusLabel: 'To do' },
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: by,
  };
}

const access = async (projectId: string, taskId: string) =>
  ((await rtdb.ref(`taskAccess/${presenceKey(projectId, taskId)}`).get()).val() ?? null) as Record<
    string,
    boolean
  > | null;

beforeAll(async () => {
  await clearFirestore();
  await rtdb.ref().set(null);
  [alice, bob, carol, dave] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await db.doc(`projects/${P}`).set(projectDoc('Work', 'WORK', alice.pid, [alice.pid]));
  await db.doc(`projects/${P}/members/${alice.pid}`).set(member('owner', alice.pid, 'creator'));
  await db.doc(`projects/${P}/members/${bob.pid}`).set(member('member', alice.pid));
  await db.doc(`projects/${P2}`).set(
    projectDoc('Home setup', 'HOME', alice.pid, [alice.pid], {
      tags: { z: { name: 'urgent', color: 'red' } },
    }),
  );
  await db.doc(`projects/${P2}/members/${alice.pid}`).set(member('owner', alice.pid, 'creator'));
  // bob can see the task after it moves to P2, so his Linked task keeps following it (A51).
  await db.doc(`projects/${P2}/members/${bob.pid}`).set(member('member', alice.pid));
  await db.doc(`projects/${H}`).set(projectDoc('Bob board', 'BOB', bob.pid, [bob.pid]));
  await db.doc(`projects/${H}/members/${bob.pid}`).set(member('owner', bob.pid, 'creator'));
  await waitDoc(`projects/${P}`, (d) => (d.memberIds as string[]).length === 2, 'P members');
  await db
    .doc(`projects/${P}`)
    .update({ tags: { u: { name: 'Urgent', color: 'red' }, g: { name: 'Gone', color: 'x' } } });
  await db.doc(`projects/${P}/tasks/${T}`).set(
    taskDoc(alice.pid, {
      assigneeIds: [carol.pid],
      tagIds: ['u', 'g'],
      dueAt: Timestamp.fromMillis(Date.parse('2026-12-20T06:30:00Z')),
      dueHasTime: false,
    }),
  );
  await waitDoc(`projects/${P}/tasks/${T}`, (d) => d.number === 1, 'T numbered');
  await waitDoc(`projects/${personalProjectId(carol.pid)}`, () => true, 'carol personal');
  await waitDoc(`projects/${personalProjectId(dave.pid)}`, () => true, 'dave personal');
});

afterAll(async () => {
  await cleanup();
});

describe('floating date-only days (E60)', () => {
  it('derives dueDate from a date-only due date', async () => {
    const t = await waitDoc(
      `projects/${P}/tasks/${T}`,
      (d) => d.dueDate === '2026-12-20',
      'dueDate',
    );
    expect(t.dueDate).toBe('2026-12-20');
  });
});

describe('Linked tasks', () => {
  it('takes the real snapshot, records the add on both sides without naming the holder', async () => {
    await db.doc(`projects/${H}/tasks/${M}`).set(mirrorDoc(bob.pid));
    const m = await waitDoc(
      `projects/${H}/tasks/${M}`,
      (d) => d.title === 'Buy router',
      'snapshot',
    );
    expect(m.snapshot).toMatchObject({
      title: 'Buy router',
      statusLabel: 'To do',
      statusCategory: 'open',
      shortId: 'WORK-1',
      projectName: 'Work',
      projectColor: '#123456',
      dueHasTime: false,
      dueDate: '2026-12-20',
      archived: false,
    });
    expect((m.snapshot as Doc).assigneeIds).toBeUndefined();
    const added = await waitAudit(
      `projects/${P}/tasks/${T}`,
      (e) => e.type === 'mirror_added',
      'source audit',
    );
    expect(added).toMatchObject({ actorId: bob.pid, meta: { side: 'original' } });
    expect(JSON.stringify(await audit(`projects/${P}/tasks/${T}`))).not.toContain(H);
    expect(await audit(`projects/${H}/tasks/${M}`)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'mirror_added',
          meta: expect.objectContaining({ side: 'linked', sourceProjectId: P }) as unknown,
        }),
      ]),
    );
    await waitDoc(`projects/${P}/tasks/${T}`, (d) => d.mirrorCount === 1, 'mirrorCount');
    // Presence access: holder members only (never the original's people).
    await waitFor(async () => (await access(H, M))?.[bob.pid] === true, 'mirror taskAccess');
    expect(Object.keys((await access(H, M)) ?? {})).toEqual([bob.pid]);
  });

  it("follows the original's status type and tells the adder (A49)", async () => {
    await edit(`projects/${P}/tasks/${T}`, alice.pid, {
      columnId: 'doing',
      statusCategory: 'in_progress',
    });
    const m = await waitDoc(
      `projects/${H}/tasks/${M}`,
      (d) => d.columnId === 'doing',
      'category sync',
    );
    expect((m.snapshot as Doc).statusLabel).toBe('In progress');
    const synced = await waitAudit(
      `projects/${H}/tasks/${M}`,
      (e) => e.type === 'mirror_synced',
      'mirror_synced',
    );
    expect(synced).toMatchObject({
      actorKind: 'system',
      meta: { statusLabel: 'In progress', toColumnId: 'doing' },
    });
    const row = await waitRow(
      bob.pid,
      (r) => r.type === 'status_moved' && r.taskId === T,
      'adder status row',
    );
    expect((row.meta as Doc).viaLinkedTask).toBe(true);
    // A placement move within the type is the holder's; another type is refused back.
    await edit(`projects/${H}/tasks/${M}`, bob.pid, { columnId: 'done', statusCategory: 'done' });
    await waitDoc(
      `projects/${H}/tasks/${M}`,
      (d) => d.columnId === 'doing' && d.statusCategory === 'in_progress',
      'placement reverted',
    );
  });

  it('stops when the adder loses access and resumes when it comes back', async () => {
    await db
      .doc(`projects/${personalProjectId(carol.pid)}/tasks/${M}`)
      .set(mirrorDoc(carol.pid, 'doing', 'in_progress'));
    await waitDoc(
      `projects/${personalProjectId(carol.pid)}/tasks/${M}`,
      (d) => d.title === 'Buy router',
      'carol mirror',
    );
    await waitDoc(`projects/${P}/tasks/${T}`, (d) => d.mirrorCount === 2, 'two mirrors');
    await edit(`projects/${P}/tasks/${T}`, alice.pid, { assigneeIds: [] });
    const frozen = await waitDoc(
      `projects/${personalProjectId(carol.pid)}/tasks/${M}`,
      (d) => d.linkState === 'frozen',
      'frozen',
    );
    expect(frozen.frozenReason).toBe('no_access');
    await waitAudit(
      `projects/${personalProjectId(carol.pid)}/tasks/${M}`,
      (e) => e.type === 'mirror_frozen',
      'frozen audit',
    );
    const row = await waitRow(carol.pid, (r) => r.type === 'mirror_frozen', 'frozen inbox');
    expect((row.meta as Doc).frozenReason).toBe('no_access');
    await edit(`projects/${P}/tasks/${T}`, alice.pid, { title: 'Buy a router' });
    await waitDoc(
      `projects/${H}/tasks/${M}`,
      (d) => d.title === 'Buy a router',
      'live one updates',
    );
    expect((await get(`projects/${personalProjectId(carol.pid)}/tasks/${M}`))?.title).toBe(
      'Buy router',
    );
    await edit(`projects/${P}/tasks/${T}`, alice.pid, { assigneeIds: [carol.pid] });
    await waitDoc(
      `projects/${personalProjectId(carol.pid)}/tasks/${M}`,
      (d) => d.linkState === 'live' && d.title === 'Buy a router',
      'resumed',
    );
    await waitAudit(
      `projects/${personalProjectId(carol.pid)}/tasks/${M}`,
      (e) => e.type === 'mirror_resumed',
      'resumed audit',
    );
  });

  it('stops when the original is deleted and resumes on restore', async () => {
    await edit(`projects/${P}/tasks/${T}`, alice.pid, { deletedAt: FieldValue.serverTimestamp() });
    await waitDoc(
      `projects/${H}/tasks/${M}`,
      (d) => d.linkState === 'frozen' && d.frozenReason === 'deleted',
      'deleted freeze',
    );
    await waitDoc(`projects/${P}/tasks/${T}`, (d) => d.mirrorCount === 0, 'count 0');
    await edit(`projects/${P}/tasks/${T}`, alice.pid, { deletedAt: null, deletedWith: null });
    await waitDoc(`projects/${H}/tasks/${M}`, (d) => d.linkState === 'live', 'restore resume');
  });

  it('refuses a Linked task without access, and a duplicate', async () => {
    await db.doc(`projects/${personalProjectId(dave.pid)}/tasks/${M}`).set(mirrorDoc(dave.pid));
    const denied = await waitDoc(
      `projects/${personalProjectId(dave.pid)}/tasks/${M}`,
      (d) => d.deletedAt != null,
      'denied',
    );
    expect((denied.serverNote as Doc).code).toBe('mirror_denied');
    await db.doc(`projects/${H}/tasks/dupe`).set(mirrorDoc(bob.pid));
    const dupe = await waitDoc(`projects/${H}/tasks/dupe`, (d) => d.deletedAt != null, 'duplicate');
    expect((dupe.serverNote as Doc).code).toBe('mirror_duplicate');
  });

  it('a project rename shows on its Linked tasks', async () => {
    await edit(`projects/${P}`, alice.pid, { name: 'Office' });
    await waitDoc(
      `projects/${H}/tasks/${M}`,
      (d) => (d.snapshot as Doc).projectName === 'Office',
      'renamed',
    );
  });
});

describe('Make a copy', () => {
  it('writes the Clones pair server-side with one History entry per task', async () => {
    await db
      .doc(`projects/${H}/tasks/copy1`)
      .set(taskDoc(bob.pid, { title: 'Buy a router (copy)', copyOf: { projectId: P, taskId: T } }));
    await waitDoc(
      `projects/${H}/tasks/copy1/links/${P}__${T}`,
      (d) => d.type === 'clones',
      'clones',
    );
    await waitDoc(
      `projects/${P}/tasks/${T}/links/${H}__copy1`,
      (d) => d.type === 'cloned_by',
      'cloned_by',
    );
    const from = await waitAudit(
      `projects/${H}/tasks/copy1`,
      (e) => e.type === 'copied_from',
      'copied_from',
    );
    expect(from.meta).toMatchObject({ otherTaskId: T, otherShortId: 'WORK-1' });
    await waitAudit(`projects/${P}/tasks/${T}`, (e) => e.type === 'copy_made', 'copy_made');
    await new Promise((r) => setTimeout(r, 1500));
    const copyAudit = await audit(`projects/${H}/tasks/copy1`);
    expect(copyAudit.map((e) => e.type)).not.toContain('link_added');
    expect(copyAudit.map((e) => e.type)).not.toContain('task_created');
  });
});

describe('time spent', () => {
  it('keeps totals per person and writes History', async () => {
    const logs = db.collection(`projects/${P}/tasks/${T}/timeLogs`);
    const log = (pid: string, minutes: number) => ({
      personId: pid,
      minutes,
      note: null,
      workDate: '2026-12-05',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      deletedAt: null,
      lastModifiedBy: pid,
    });
    await logs.doc('l1').set(log(carol.pid, 90));
    await logs.doc('l2').set(log(bob.pid, 30));
    await waitDoc(`projects/${P}/tasks/${T}`, (d) => d.timeLoggedMinutes === 120, 'total');
    await logs
      .doc('l1')
      .update({ minutes: 60, lastModifiedBy: carol.pid, updatedAt: FieldValue.serverTimestamp() });
    await logs.doc('l2').update({
      deletedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: bob.pid,
      updatedAt: FieldValue.serverTimestamp(),
    });
    const t = await waitDoc(
      `projects/${P}/tasks/${T}`,
      (d) => d.timeLoggedMinutes === 60,
      'total after edits',
    );
    expect(t.timeByPerson).toEqual({ [carol.pid]: 60 });
    // Any time log event brings the total up to date, so it can be right before all History is in.
    await waitFor(async () => {
      const types = (await audit(`projects/${P}/tasks/${T}`)).map((e) => e.type);
      return ['time_logged', 'time_edited', 'time_deleted'].every((x) => types.includes(x));
    }, 'time History');
  });
});

describe('Move to project', () => {
  it('moves the task, subtask, comments, relations, files and Linked tasks; leaves a tombstone', async () => {
    await db
      .doc(`projects/${P}/tasks/sub1`)
      .set(taskDoc(alice.pid, { title: 'Subtask', parentId: T }));
    await waitDoc(`projects/${P}/tasks/sub1`, (d) => typeof d.number === 'number', 'sub numbered');
    await db.doc(`projects/${P}/tasks/${T}/comments/c1`).set({
      authorId: alice.pid,
      body: 'Before the move',
      parentCommentId: null,
      mentionIds: [],
      reactions: {},
      createdAt: FieldValue.serverTimestamp(),
      editedAt: null,
      deletedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });
    await waitAudit(`projects/${P}/tasks/${T}`, (e) => e.type === 'comment_added', 'comment audit');
    const bucket = getStorage(getApps()[0]).bucket(`${PROJECT_ID}.appspot.com`);
    await db.doc(`projects/${P}/tasks/${T}/attachments/a1`).set({
      uploaderId: alice.pid,
      name: 'a.txt',
      mime: 'text/plain',
      size: 5,
      storagePath: `attachments/${P}/${T}/a1/file`,
      thumbPath: null,
      width: null,
      height: null,
      commentId: null,
      createdAt: FieldValue.serverTimestamp(),
      deletedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });
    await bucket.file(`attachments/${P}/${T}/a1/file`).save('hello');
    await waitAudit(
      `projects/${P}/tasks/${T}`,
      (e) => e.type === 'attachment_added',
      'attachment audit',
    );

    const r = await alice.call<MoveTaskResult>('moveTask', {
      projectId: P,
      taskId: T,
      toProjectId: P2,
    });
    expect(r).toMatchObject({
      projectId: P2,
      taskId: T,
      shortId: 'HOME-1',
      movedCount: 2,
      droppedTagNames: ['Gone'],
    });

    const moved = await get(`projects/${P2}/tasks/${T}`);
    expect(moved).toMatchObject({
      number: 1,
      previousShortIds: ['WORK-1'],
      tagIds: ['z'],
      columnId: 'doing',
    });
    expect(await get(`projects/${P2}/tasks/sub1`)).toMatchObject({ parentId: T, ancestorIds: [T] });
    const tomb = await get(`projects/${P}/tasks/${T}`);
    expect(tomb?.movedTo).toEqual({ projectId: P2, taskId: T });
    expect(tomb?.deletedAt).toBeTruthy();
    expect((await get(`projects/${P2}/tasks/${T}/comments/c1`))?.body).toBe('Before the move');
    const hist = await audit(`projects/${P2}/tasks/${T}`);
    expect(hist.filter((e) => e.type === 'comment_added')).toHaveLength(1);
    expect(hist.find((e) => e.type === 'moved_project')?.meta).toMatchObject({
      fromShortId: 'WORK-1',
      toShortId: 'HOME-1',
      droppedTagNames: ['Gone'],
    });
    // Clones pair re-pointed on the copy's side.
    expect(await get(`projects/${H}/tasks/copy1/links/${P2}__${T}`)).toMatchObject({
      otherProjectId: P2,
    });
    expect(await get(`projects/${H}/tasks/copy1/links/${P}__${T}`)).toBeNull();
    // Files copied; Linked task follows.
    const [exists] = await bucket.file(`attachments/${P2}/${T}/a1/file`).exists();
    expect(exists).toBe(true);
    expect((await get(`projects/${P2}/tasks/${T}/attachments/a1`))?.storagePath).toBe(
      `attachments/${P2}/${T}/a1/file`,
    );
    await waitDoc(
      `projects/${H}/tasks/${M}`,
      (d) => (d.source as Doc).projectId === P2 && (d.snapshot as Doc).shortId === 'HOME-1',
      'mirror follows move',
    );
    // Inbox: the assignee, not the mover.
    const row = await waitRow(carol.pid, (x) => x.type === 'moved_project', 'moved row');
    expect(row.meta).toMatchObject({ projectName: 'Office', toProjectName: 'Home setup' });
    expect((await inbox(alice.pid)).some((x) => x.type === 'moved_project')).toBe(false);
    // Presence access moved with it.
    await waitFor(
      async () => (await access(P, T)) === null && !!(await access(P2, T))?.[carol.pid],
      'access moved',
    );
    // Old subcollections are gone; a second move of the tombstone is refused.
    expect((await db.collection(`projects/${P}/tasks/${T}/comments`).get()).size).toBe(0);
    await expect(
      alice.call('moveTask', { projectId: P, taskId: T, toProjectId: P2 }),
    ).rejects.toThrow();
  });
});

describe('repeats', () => {
  const R = 'rep1';
  it('creates the next task once, with open subtasks unchecked and no assignment row', async () => {
    const due = {
      dueAtMs: dateOnlyInstantMs('2026-12-07'),
      dueHasTime: false,
      dueDate: '2026-12-07',
    };
    const recurrence = buildRecurrence({
      rule: presetRule('weekly', due, 'Asia/Kolkata'),
      due,
      seriesId: R,
    });
    await db.doc(`projects/${P2}/tasks/${R}`).set(
      taskDoc(alice.pid, {
        title: 'Water plants',
        assigneeIds: [carol.pid],
        checklist: [{ id: 'k1', text: 'Balcony', done: true }],
        dueAt: Timestamp.fromMillis(due.dueAtMs),
        dueHasTime: false,
        dueDate: due.dueDate,
        recurrence,
      }),
    );
    await db
      .doc(`projects/${P2}/tasks/rs1`)
      .set(taskDoc(alice.pid, { title: 'Fill can', parentId: R }));
    await db.doc(`projects/${P2}/tasks/rs2`).set(
      taskDoc(alice.pid, {
        title: 'Done sub',
        parentId: R,
        columnId: 'done',
        statusCategory: 'done',
      }),
    );
    await waitDoc(
      `projects/${P2}/tasks/rs2`,
      (d) => Array.isArray(d.ancestorIds) && d.ancestorIds.length === 1,
      'sub ancestors',
    );
    await waitDoc(
      `projects/${P2}/tasks/rs1`,
      (d) => Array.isArray(d.ancestorIds) && d.ancestorIds.length === 1,
      'sub ancestors 1',
    );
    await edit(`projects/${P2}/tasks/${R}`, carol.pid, {
      columnId: 'done',
      statusCategory: 'done',
      [`completion.doneBy.${carol.pid}`]: FieldValue.serverTimestamp(),
    });
    const next = await waitDoc(
      `projects/${P2}/tasks/${R}_r1`,
      (d) => typeof d.number === 'number',
      'next task',
    );
    expect(next).toMatchObject({
      title: 'Water plants',
      statusCategory: 'open',
      assigneeIds: [carol.pid],
      checklist: [{ id: 'k1', text: 'Balcony', done: false }],
      dueHasTime: false,
    });
    expect((next.recurrence as Doc).index).toBe(1);
    expect((next.recurrence as Doc).previousTaskId).toBe(R);
    expect(String(next.dueDate) > '2026-12-07').toBe(true);
    const subs = (
      await db.collection(`projects/${P2}/tasks`).where('parentId', '==', `${R}_r1`).get()
    ).docs.map((d) => [d.get('title'), d.get('inheritedIds')] as unknown[]);
    expect(subs).toEqual([['Fill can', [carol.pid]]]);
    expect((await get(`projects/${P2}/tasks/${R}`))?.recurrence).toMatchObject({
      nextTaskId: `${R}_r1`,
    });
    const spawned = await waitAudit(
      `projects/${P2}/tasks/${R}`,
      (e) => e.type === 'recurrence_spawned',
      'spawned audit',
    );
    // "Next one created: {ID}, due {date}" without the next task on the phone.
    const project2 = (await get(`projects/${P2}`)) as Doc;
    expect(spawned.meta).toMatchObject({
      nextTaskId: `${R}_r1`,
      nextShortId: `${String(project2.key)}-${String(next.number)}`,
      dueDate: next.dueDate,
    });
    await waitAudit(
      `projects/${P2}/tasks/${R}_r1`,
      (e) => e.type === 'created_from_recurrence',
      'created audit',
    );
    await new Promise((r) => setTimeout(r, 1500));
    expect(
      (await inbox(carol.pid)).some((x) => x.type === 'assigned' && x.taskId === `${R}_r1`),
    ).toBe(false);
    // Reopen and complete again: nothing new.
    await edit(`projects/${P2}/tasks/${R}`, alice.pid, {
      columnId: 'todo',
      statusCategory: 'open',
      'completion.doneBy': {},
    });
    await edit(`projects/${P2}/tasks/${R}`, alice.pid, {
      columnId: 'done',
      statusCategory: 'done',
    });
    await new Promise((r) => setTimeout(r, 2500));
    expect((await db.doc(`projects/${P2}/tasks/${R}_r2`).get()).exists).toBe(false);
  });

  it('without its due date it goes on repeating, and the next one comes on its day (KD-86)', async () => {
    const id = `${R}_r1`;
    const day = String((await get(`projects/${P2}/tasks/${id}`))?.dueDate);
    await edit(`projects/${P2}/tasks/${id}`, alice.pid, { dueAt: null, dueHasTime: false });
    const kept = await waitDoc(
      `projects/${P2}/tasks/${id}`,
      (d) => d.dueDate == null && !!(d.recurrence as { anchor?: Doc } | null)?.anchor?.on,
      'schedule day',
    );
    expect(kept.recurrence).toMatchObject({ seriesId: R, anchor: { on: day } });
    await edit(`projects/${P2}/tasks/${id}`, alice.pid, {
      columnId: 'done',
      statusCategory: 'done',
    });
    const waiting = await waitDoc(
      `projects/${P2}/tasks/${id}`,
      (d) => d.nextRepeatAt != null,
      'waiting for its day',
    );
    expect((await db.doc(`projects/${P2}/tasks/${R}_r2`).get()).exists).toBe(false);
    const at = (waiting.nextRepeatAt as Timestamp).toMillis();
    expect(await makeDueRepeats(db, at)).toMatchObject({ made: 1 });
    const next = await waitDoc(
      `projects/${P2}/tasks/${R}_r2`,
      (d) => typeof d.number === 'number',
      'next task',
    );
    expect(next).toMatchObject({ dueAt: null, title: 'Water plants', assigneeIds: [carol.pid] });
    const types = (await audit(`projects/${P2}/tasks/${id}`)).map((e) => e.type);
    expect(types).not.toContain('recurrence_stopped');
    expect(types).not.toContain('recurrence_changed');
  });
});

describe('daily summary', () => {
  it('keeps digestNextAt from prefs and writes one quiet row per day', async () => {
    await db.doc(`people/${carol.pid}/prefs/main`).set({
      timeZone: 'Asia/Kolkata',
      digest: { enabled: true, time: '08:00' },
      updatedAt: FieldValue.serverTimestamp(),
    });
    const person = await waitDoc(
      `people/${carol.pid}`,
      (d) => d.digestNextAt != null,
      'digestNextAt',
    );
    const at = (person.digestNextAt as Timestamp).toMillis();
    expect(at).toBe(digestNextAt({ enabled: true, time: '08:00' }, 'Asia/Kolkata', at - 60_000));
    await db.doc(`projects/${P2}/tasks/overdue1`).set(
      taskDoc(alice.pid, {
        title: 'Pay rent',
        assigneeIds: [carol.pid],
        dueAt: Timestamp.fromMillis(dateOnlyInstantMs('2026-01-02')),
        dueHasTime: false,
      }),
    );
    await waitDoc(
      `projects/${P2}/tasks/overdue1`,
      (d) => Array.isArray(d.responsibleIds),
      'responsible',
    );
    await db.doc(`people/${carol.pid}/devices/d1`).set({
      token: 'tok-carol',
      platform: 'ios',
      appVersion: '1',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const sent: unknown[] = [];

    const sender: PushSender = (m) => {
      sent.push(m);
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      return Promise.resolve(m.tokens.map((token) => ({ token, ok: true })));
    };
    const r = await runDigest(db, at, sender);
    expect(r.sent).toBeGreaterThanOrEqual(1);
    const row = (await inbox(carol.pid)).find((x) => x.type === 'daily_summary');
    expect(row).toMatchObject({ mergeable: false, actorIds: [] });
    expect(String(row?.groupKey)).toMatch(/^digest-\d{4}-\d{2}-\d{2}$/);
    expect((row?.meta as Doc).overdue).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(sent[0])).toContain('passive');
    const after = await get(`people/${carol.pid}`);
    expect((after?.digestNextAt as Timestamp).toMillis()).toBeGreaterThan(at);
    // Same day again: no second row.
    await runDigest(db, at + 1000, sender);
    expect((await inbox(carol.pid)).filter((x) => x.type === 'daily_summary')).toHaveLength(1);
  });
});

describe('groups and number change', () => {
  it('reassignPerson all_mine swaps the person in my groups', async () => {
    await db.doc(`people/${alice.pid}/groups/g1`).set({
      name: 'Helpers',
      memberPersonIds: [carol.pid, bob.pid],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const r = await alice.call<{ movedGroups: number; toPersonId: string }>('reassignPerson', {
      fromPersonId: carol.pid,
      toPhoneE164: nextPhone(),
      scope: 'all_mine',
    });
    expect(r.movedGroups).toBe(1);
    expect((await get(`people/${alice.pid}/groups/g1`))?.memberPersonIds).toEqual([
      r.toPersonId,
      bob.pid,
    ]);
  });
});
