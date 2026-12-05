import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { defaultColumns } from '@karyavali/shared';
import {
  cleanup,
  clearFirestore,
  db,
  expectStatus,
  nextPhone,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

let alice: TestUser;
let bob: TestUser;
const P = 'proj1';

async function auditEvents(taskId: string, projectId = P) {
  const snap = await db
    .collection(`projects/${projectId}/tasks/${taskId}/audit`)
    .orderBy('at')
    .get();
  return snap.docs.map((d) => d.data() as Record<string, unknown>);
}

async function waitForEvents(taskId: string, count: number, what: string) {
  return waitFor(async () => {
    const events = await auditEvents(taskId);
    return events.length >= count ? events : null;
  }, what);
}

beforeAll(async () => {
  await clearFirestore();
  alice = await signUp(nextPhone());
  bob = await signUp(nextPhone());
  // Project as the app creates it (rules are covered in test/rules).
  await db.doc(`projects/${P}`).set({
    name: 'Home',
    key: 'HOME',
    nextNumber: 1,
    ownerId: alice.pid,
    memberIds: [alice.pid],
    columns: defaultColumns(),
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    lastModifiedBy: alice.pid,
  });
  await db.doc(`projects/${P}/members/${alice.pid}`).set({
    role: 'owner',
    state: 'active',
    addedBy: alice.pid,
    addedAt: FieldValue.serverTimestamp(),
    via: 'creator',
  });
});
afterAll(async () => {
  await cleanup();
});

function newTask(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Buy milk',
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
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
    ...overrides,
  };
}

describe('onMemberWrite', () => {
  it('keeps memberIds in sync with the members subcollection', async () => {
    await db.doc(`projects/${P}/members/${bob.pid}`).set({
      role: 'member',
      state: 'active',
      addedBy: alice.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'invite',
    });
    await waitFor(
      async () =>
        ((await db.doc(`projects/${P}`).get()).get('memberIds') as string[]).includes(bob.pid),
      'bob in memberIds',
    );
    await db.doc(`projects/${P}/members/ghost`).set({
      role: 'viewer',
      state: 'pending',
      addedBy: alice.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'invite',
    });
    await waitFor(
      async () =>
        ((await db.doc(`projects/${P}`).get()).get('memberIds') as string[]).includes('ghost'),
      'ghost added',
    );
    await db.doc(`projects/${P}/members/ghost`).delete();
    await waitFor(
      async () =>
        !((await db.doc(`projects/${P}`).get()).get('memberIds') as string[]).includes('ghost'),
      'ghost removed',
    );
    expect(((await db.doc(`projects/${P}`).get()).get('memberIds') as string[]).sort()).toEqual(
      [alice.pid, bob.pid].sort(),
    );
  });
});

describe('onTaskWrite', () => {
  it('audits creation, assigns the short number and responsibleIds', async () => {
    await db.doc(`projects/${P}/tasks/t1`).set(newTask());
    const [created] = await waitForEvents('t1', 1, 'task_created');
    expect(created).toMatchObject({
      type: 'task_created',
      actorId: alice.pid,
      actorKind: 'user',
      meta: { title: 'Buy milk' },
    });
    expect(created!.at).toBeDefined();
    const task = await waitFor(async () => {
      const d = (await db.doc(`projects/${P}/tasks/t1`).get()).data();
      return typeof d?.number === 'number' && Array.isArray(d.responsibleIds) ? d : null;
    }, 'number and responsibleIds');
    expect(task.number).toBe(1);
    expect(task.responsibleIds).toEqual([alice.pid]);
    expect((await db.doc(`projects/${P}`).get()).get('nextNumber')).toBe(2);
  });

  it('numbers tasks sequentially', async () => {
    await db.doc(`projects/${P}/tasks/t2`).set(newTask({ title: 'Second' }));
    const n = await waitFor(
      async () =>
        (await db.doc(`projects/${P}/tasks/t2`).get()).get('number') as number | undefined,
      't2 number',
    );
    expect(n).toBe(2);
  });

  it('attributes an update to lastModifiedBy with typed events', async () => {
    await waitForEvents('t1', 1, 't1 created');
    await db.doc(`projects/${P}/tasks/t1`).update({
      title: 'Buy oat milk',
      columnId: 'doing',
      statusCategory: 'in_progress',
      assigneeIds: [bob.pid],
      lastModifiedBy: bob.pid,
      updatedAt: FieldValue.serverTimestamp(),
    });
    const events = await waitForEvents('t1', 4, 'update events');
    const byType = Object.fromEntries(
      events
        .slice(1)
        .map((e) => [e.type === 'field_changed' ? `field:${String(e.field)}` : String(e.type), e]),
    ) as Record<string, Record<string, unknown>>;
    expect(byType['field:title']).toMatchObject({
      actorId: bob.pid,
      actorKind: 'user',
      old: 'Buy milk',
      new: 'Buy oat milk',
    });
    expect(byType.status_moved).toMatchObject({
      actorId: bob.pid,
      old: 'todo',
      new: 'doing',
      meta: { oldCategory: 'open', newCategory: 'in_progress' },
    });
    expect(byType.assignee_added).toMatchObject({ actorId: bob.pid, new: bob.pid });
    await waitFor(
      async () =>
        ((await db.doc(`projects/${P}/tasks/t1`).get()).get('responsibleIds') as string[])[0] ===
        bob.pid,
      'responsibleIds = assignees',
    );
    // The Function's own writes (number, responsibleIds) add no History entries.
    await new Promise((r) => setTimeout(r, 1500));
    expect(await auditEvents('t1')).toHaveLength(4);
  });

  it('records completion and soft delete with the right actor', async () => {
    await db.doc(`projects/${P}/tasks/t3`).set(newTask({ assigneeIds: [bob.pid] }));
    await waitForEvents('t3', 1, 't3 created');
    await db.doc(`projects/${P}/tasks/t3`).update({
      'completion.doneBy': { [bob.pid]: FieldValue.serverTimestamp() },
      lastModifiedBy: bob.pid,
    });
    const [, done] = await waitForEvents('t3', 2, 'completed_by');
    expect(done).toMatchObject({
      type: 'completed_by',
      actorId: bob.pid,
      new: bob.pid,
      meta: { taskComplete: true },
    });
    await db
      .doc(`projects/${P}/tasks/t3`)
      .update({ deletedAt: FieldValue.serverTimestamp(), lastModifiedBy: alice.pid });
    // M2: completing in "Anyone completes" also moved it to Done (status_moved), so wait by type.
    const deleted = await waitFor(
      async () => (await auditEvents('t3')).find((e) => e.type === 'task_deleted') ?? null,
      'task_deleted',
    );
    expect(deleted).toMatchObject({ type: 'task_deleted', actorId: alice.pid });
  });
});

describe('onCommentWrite', () => {
  it('writes comment History on the parent task, attributed to the author', async () => {
    await db.doc(`projects/${P}/tasks/t4`).set(newTask());
    await waitForEvents('t4', 1, 't4 created');
    await db.doc(`projects/${P}/tasks/t4/comments/c1`).set({
      authorId: bob.pid,
      body: 'On it',
      lastModifiedBy: bob.pid,
      createdAt: FieldValue.serverTimestamp(),
    });
    const [, added] = await waitForEvents('t4', 2, 'comment_added');
    expect(added).toMatchObject({
      type: 'comment_added',
      actorId: bob.pid,
      new: 'On it',
      meta: { commentId: 'c1' },
    });
    await db
      .doc(`projects/${P}/tasks/t4/comments/c1`)
      .update({ body: 'Done', lastModifiedBy: bob.pid });
    const events = await waitForEvents('t4', 3, 'comment_edited');
    expect(events[2]).toMatchObject({
      type: 'comment_edited',
      actorId: bob.pid,
      old: 'On it',
      new: 'Done',
    });
  });
});

describe('recordShare', () => {
  it('adds a shared_whatsapp History entry for people with access', async () => {
    await db.doc(`projects/${P}/tasks/t5`).set(newTask());
    await waitForEvents('t5', 1, 't5 created');
    await expect(
      bob.call('recordShare', { projectId: P, taskId: 't5', personIds: ['amit', 'raj', 'amit'] }),
    ).resolves.toEqual({ ok: true });
    const events = await waitForEvents('t5', 2, 'shared_whatsapp');
    expect(events.find((e) => e.type === 'shared_whatsapp')).toMatchObject({
      actorId: bob.pid,
      actorKind: 'user',
      meta: { channel: 'whatsapp', personIds: ['amit', 'raj'] },
    });
    // Older apps send no personIds.
    await bob.call('recordShare', { projectId: P, taskId: 't5' });
    const again = await waitForEvents('t5', 3, 'second shared_whatsapp');
    expect(
      again
        .filter((e) => e.type === 'shared_whatsapp')
        .map((e) => (e.meta as { personIds?: unknown } | null)?.personIds),
    ).toContainEqual([]);
    await expectStatus(
      bob.call('recordShare', { projectId: P, taskId: 't5', personIds: 'amit' }),
      'INVALID_ARGUMENT',
    );
    await expectStatus(
      bob.call('recordShare', { projectId: P, taskId: 't5', personIds: ['a/b'] }),
      'INVALID_ARGUMENT',
    );

    const outsider = await signUp(nextPhone());
    await expectStatus(
      outsider.call('recordShare', { projectId: P, taskId: 't5' }),
      'PERMISSION_DENIED',
    );
    await expectStatus(bob.call('recordShare', { projectId: P, taskId: 'nope' }), 'NOT_FOUND');
    await expectStatus(bob.call('recordShare', { projectId: P }), 'INVALID_ARGUMENT');
  });
});
