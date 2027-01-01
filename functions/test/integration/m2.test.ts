/**
 * M2a Functions end to end on the emulators: relations and blockers,
 * completion resolution, subtask counts, members (pending -> active on
 * sign-up, project History), project cards for task-only access, the member
 * callables, comment deletion and description coalescing.
 */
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
let carol: TestUser;
const P = 'm2proj';

const docData = async (path: string) => (await db.doc(path).get()).data();

async function events(path: string) {
  const snap = await db.collection(`${path}/audit`).orderBy('at').get();
  return snap.docs.map((d) => d.data() as Record<string, unknown>);
}

async function waitForEvent(
  path: string,
  type: string,
  extra?: (e: Record<string, unknown>) => boolean,
) {
  return waitFor(async () => {
    const list = await events(path);
    return list.find((e) => e.type === type && (!extra || extra(e))) ?? null;
  }, `${type} on ${path}`);
}

function newTask(o: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Task',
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
  };
}

async function addMember(personId: string, role: string, state = 'active', o = {}) {
  await db.doc(`projects/${P}/members/${personId}`).set({
    role,
    state,
    addedBy: alice.pid,
    addedAt: FieldValue.serverTimestamp(),
    via: 'invite',
    ...o,
  });
}

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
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
  await addMember(alice.pid, 'owner', 'active', { via: 'creator' });
  await addMember(bob.pid, 'member');
  await waitFor(
    async () => ((await docData(`projects/${P}`))?.memberIds as string[]).includes(bob.pid),
    'bob in memberIds',
  );
});
afterAll(async () => {
  await cleanup();
});

describe('relations and blockers', () => {
  it('mirrors the inverse, writes History on both tasks and keeps openBlockerCount', async () => {
    await db.doc(`projects/${P}/tasks/A`).set(newTask({ title: 'Install' }));
    await db.doc(`projects/${P}/tasks/B`).set(newTask({ title: 'Buy router' }));
    await db.doc(`projects/${P}/tasks/A/links/${P}__B`).set({
      type: 'blocked_by',
      otherProjectId: P,
      otherTaskId: 'B',
      createdBy: bob.pid,
      createdAt: FieldValue.serverTimestamp(),
      deletedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: bob.pid,
    });
    const inverse = await waitFor(() => docData(`projects/${P}/tasks/B/links/${P}__A`), 'inverse');
    expect(inverse).toMatchObject({ type: 'blocks', otherTaskId: 'A', lastModifiedBy: bob.pid });
    const onA = await waitForEvent(`projects/${P}/tasks/A`, 'link_added');
    expect(onA).toMatchObject({
      actorId: bob.pid,
      meta: { relationType: 'blocked_by', otherTitle: 'Buy router' },
    });
    const onB = await waitForEvent(`projects/${P}/tasks/B`, 'link_added');
    expect(onB).toMatchObject({ meta: { relationType: 'blocks', otherTaskId: 'A' } });
    await waitFor(
      async () => (await docData(`projects/${P}/tasks/A`))?.openBlockerCount === 1,
      'blocked',
    );
    expect((await docData(`projects/${P}/tasks/A`))?.openBlockerIds).toEqual(['B']);

    // Completing the blocker unblocks A.
    await db.doc(`projects/${P}/tasks/B`).update({
      columnId: 'done',
      statusCategory: 'done',
      [`completion.doneBy.${alice.pid}`]: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });
    await waitFor(
      async () => (await docData(`projects/${P}/tasks/A`))?.openBlockerCount === 0,
      'unblocked',
    );

    // Removing on B's side removes A's side too.
    await db.doc(`projects/${P}/tasks/B/links/${P}__A`).update({
      deletedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });
    await waitFor(
      async () => (await docData(`projects/${P}/tasks/A/links/${P}__B`))?.deletedAt != null,
      'removed on A',
    );
    await waitForEvent(`projects/${P}/tasks/A`, 'link_removed');
    await waitFor(
      async () => ((await docData(`projects/${P}/tasks/A`))?.blockedByIds as string[]).length === 0,
      'blockedByIds cleared',
    );
    // Exactly one link_added per side: the echo wrote nothing.
    expect(
      (await events(`projects/${P}/tasks/A`)).filter((e) => e.type === 'link_added'),
    ).toHaveLength(1);
  });
});

describe('completion and subtasks', () => {
  it('moves to Done when everyone has completed (Everyone completes)', async () => {
    await db
      .doc(`projects/${P}/tasks/E`)
      .set(newTask({ assigneeIds: [alice.pid, bob.pid], completion: { mode: 'all', doneBy: {} } }));
    await db.doc(`projects/${P}/tasks/E`).update({
      [`completion.doneBy.${alice.pid}`]: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });
    await waitForEvent(`projects/${P}/tasks/E`, 'completed_by');
    expect((await docData(`projects/${P}/tasks/E`))?.statusCategory).toBe('open');
    await db.doc(`projects/${P}/tasks/E`).update({
      [`completion.doneBy.${bob.pid}`]: FieldValue.serverTimestamp(),
      lastModifiedBy: bob.pid,
    });
    const moved = await waitForEvent(`projects/${P}/tasks/E`, 'status_moved');
    expect(moved).toMatchObject({
      actorId: bob.pid,
      meta: { reason: 'completed_by_all', newCategory: 'done' },
    });
    expect((await docData(`projects/${P}/tasks/E`))?.columnId).toBe('done');
  });

  it('keeps subtaskCount and subtaskDoneCount on the parent', async () => {
    await db.doc(`projects/${P}/tasks/PARENT`).set(newTask({ title: 'Parent' }));
    await db.doc(`projects/${P}/tasks/S1`).set(newTask({ parentId: 'PARENT' }));
    await db
      .doc(`projects/${P}/tasks/S2`)
      .set(newTask({ parentId: 'PARENT', columnId: 'done', statusCategory: 'done' }));
    await waitFor(async () => {
      const p = await docData(`projects/${P}/tasks/PARENT`);
      return p?.subtaskCount === 2 && p.subtaskDoneCount === 1;
    }, 'counts 2/1');
    await db
      .doc(`projects/${P}/tasks/S1`)
      .update({ deletedAt: FieldValue.serverTimestamp(), lastModifiedBy: alice.pid });
    await waitFor(
      async () => (await docData(`projects/${P}/tasks/PARENT`))?.subtaskCount === 1,
      'count 1',
    );
  });

  it('coalesces description autosaves into one History entry', async () => {
    await db.doc(`projects/${P}/tasks/D`).set(newTask());
    await waitForEvent(`projects/${P}/tasks/D`, 'task_created');
    for (const text of ['He', 'Hello', 'Hello world'.repeat(60)]) {
      await db.doc(`projects/${P}/tasks/D`).update({
        description: text,
        updatedAt: FieldValue.serverTimestamp(),
        lastModifiedBy: alice.pid,
      });
      await waitFor(
        async () => {
          const list = await events(`projects/${P}/tasks/D`);
          const e = list.find((x) => x.field === 'description');
          return e && String(e.new).startsWith(text.slice(0, 20)) ? e : null;
        },
        `description ${text.slice(0, 5)}`,
      );
    }
    const desc = (await events(`projects/${P}/tasks/D`)).filter((e) => e.field === 'description');
    expect(desc).toHaveLength(1);
    expect(desc[0]).toMatchObject({ old: '', meta: { truncated: ['new'] } });
    expect(String(desc[0]?.new)).toHaveLength(500);
  });
});

describe('task-only access and project cards', () => {
  it('a non-member assignee gets read access to the project card, and keeps it (KD-103)', async () => {
    await waitFor(async () => (await docData(`projectCards/${P}`))?.key === 'HOME', 'card');
    await db.doc(`projects/${P}/tasks/C`).set(newTask({ assigneeIds: [carol.pid] }));
    await waitFor(
      async () => ((await docData(`projectCards/${P}`))?.accessIds as string[]).includes(carol.pid),
      'carol in accessIds',
    );
    expect((await docData(`projectCards/${P}`))?.taskAccessIds).toEqual([carol.pid]);
    // "Unassign me": her only task. She stays in the project until she leaves or is removed.
    await db.doc(`projects/${P}/tasks/C`).update({
      assigneeIds: [],
      responsibleIds: [alice.pid],
      lastModifiedBy: carol.pid,
    });
    const removed = await waitForEvent(`projects/${P}/tasks/C`, 'assignee_removed');
    expect(removed.meta).toEqual({ self: true });
    await waitFor(
      async () => ((await docData(`projectCards/${P}`))?.taskAccessIds as string[]).length === 0,
      'carol has no task',
    );
    const card = await docData(`projectCards/${P}`);
    expect(card?.taskPeopleIds).toEqual([carol.pid]);
    expect(card?.accessIds).toContain(carol.pid);
    expect((await docData(`projects/${P}`))?.memberIds).not.toContain(carol.pid);
  });
});

describe('members', () => {
  it('a pending member becomes active on sign-up; History says so', async () => {
    const phone = nextPhone();
    const { personId } = await alice.call<{ personId: string }>('ensureDormantPerson', { phone });
    await addMember(personId, 'member', 'pending', { via: 'assignment', viaTaskId: 'A' });
    await db
      .doc(`projects/${P}/tasks/A`)
      .update({ assigneeIds: [personId], lastModifiedBy: alice.pid });
    const added = await waitForEvent(`projects/${P}`, 'member_added', (e) => e.new === personId);
    expect(added).toMatchObject({
      actorId: alice.pid,
      meta: { state: 'pending', via: 'assignment' },
    });
    await waitForEvent(`projects/${P}/tasks/A`, 'added_to_project');
    const dan = await signUp(phone);
    expect(dan.pid).toBe(personId);
    await waitFor(
      async () => (await docData(`projects/${P}/members/${personId}`))?.state === 'active',
      'member active',
    );
    const joined = await waitForEvent(`projects/${P}`, 'member_joined');
    expect(joined).toMatchObject({ actorId: personId, actorKind: 'system' });
    await waitForEvent(`projects/${P}/tasks/A`, 'person_joined');
  });

  it('role change is in project History', async () => {
    await db.doc(`projects/${P}/members/${bob.pid}`).update({
      role: 'viewer',
      lastModifiedBy: alice.pid,
      updatedAt: FieldValue.serverTimestamp(),
    });
    const e = await waitForEvent(`projects/${P}`, 'member_role_changed');
    expect(e).toMatchObject({ actorId: alice.pid, old: 'member', new: 'viewer' });
    await db
      .doc(`projects/${P}/members/${bob.pid}`)
      .update({ role: 'member', lastModifiedBy: alice.pid });
  });

  it('callables: guards, transfer ownership, remove and unassign, leave', async () => {
    await expectStatus(
      bob.call('transferOwnership', { projectId: P, toPersonId: bob.pid }),
      'INVALID_ARGUMENT',
    );
    await expectStatus(
      bob.call('removeMember', { projectId: P, personId: alice.pid }),
      'FAILED_PRECONDITION',
    );
    await expectStatus(alice.call('leaveProject', { projectId: P }), 'FAILED_PRECONDITION');
    // Own tasks only (KD-103): she can leave, once.
    await carol.call('leaveProject', { projectId: P });
    expect((await docData(`projectCards/${P}`))?.accessIds).not.toContain(carol.pid);
    await expectStatus(carol.call('leaveProject', { projectId: P }), 'FAILED_PRECONDITION');

    await alice.call('transferOwnership', { projectId: P, toPersonId: bob.pid });
    expect((await docData(`projects/${P}`))?.ownerId).toBe(bob.pid);
    expect((await docData(`projects/${P}/members/${bob.pid}`))?.role).toBe('owner');
    expect((await docData(`projects/${P}/members/${alice.pid}`))?.role).toBe('member');
    await waitForEvent(`projects/${P}`, 'owner_transferred');

    // Bob (now owner) removes alice and unassigns her.
    await db.doc(`projects/${P}/tasks/R`).set(newTask({ assigneeIds: [alice.pid, carol.pid] }));
    await waitFor(
      async () => Array.isArray((await docData(`projects/${P}/tasks/R`))?.responsibleIds),
      'R settled',
    );
    const res = await bob.call<{ unassignedCount: number }>('removeMember', {
      projectId: P,
      personId: alice.pid,
      unassign: true,
    });
    expect(res.unassignedCount).toBeGreaterThanOrEqual(1);
    const un = await waitForEvent(`projects/${P}/tasks/R`, 'assignee_removed');
    expect(un).toMatchObject({ actorId: bob.pid, meta: { reason: 'member_removed' } });
    await waitFor(
      async () => !((await docData(`projects/${P}`))?.memberIds as string[]).includes(alice.pid),
      'alice removed',
    );
    expect((await waitForEvent(`projects/${P}`, 'member_removed')).meta).toMatchObject({
      personId: alice.pid,
    });

    // A new member leaves.
    await db.doc(`projects/${P}/members/${carol.pid}`).set({
      role: 'viewer',
      state: 'active',
      addedBy: bob.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'invite',
    });
    await waitFor(
      async () => ((await docData(`projects/${P}`))?.memberIds as string[]).includes(carol.pid),
      'carol member',
    );
    await carol.call('leaveProject', { projectId: P });
    await waitForEvent(
      `projects/${P}`,
      'member_left',
      (e) => (e.meta as { role: string | null }).role === 'viewer',
    );
    // She is still assigned to R: task-only access through the card.
    await waitFor(
      async () =>
        ((await docData(`projectCards/${P}`))?.taskAccessIds as string[]).includes(carol.pid),
      'carol task-only again',
    );
    expect((await docData(`projectCards/${P}`))?.taskPeopleIds).not.toContain(carol.pid);
  });
});

describe('comments', () => {
  it('replies name the parent author; deleted text goes to the author only', async () => {
    const c = (id: string, o: Record<string, unknown>) =>
      db.doc(`projects/${P}/tasks/B/comments/${id}`).set({
        authorId: bob.pid,
        body: 'hi',
        parentCommentId: null,
        mentionIds: [],
        reactions: {},
        createdAt: FieldValue.serverTimestamp(),
        editedAt: null,
        deletedAt: null,
        updatedAt: FieldValue.serverTimestamp(),
        lastModifiedBy: bob.pid,
        ...o,
      });
    await c('top', {});
    await c('reply', { authorId: carol.pid, lastModifiedBy: carol.pid, parentCommentId: 'top' });
    const reply = await waitForEvent(
      `projects/${P}/tasks/B`,
      'comment_added',
      (e) => (e.meta as { commentId: string }).commentId === 'reply',
    );
    expect(reply.meta).toMatchObject({ parentAuthorId: bob.pid });
    await db.doc(`projects/${P}/tasks/B/comments/top`).update({
      deletedAt: FieldValue.serverTimestamp(),
      body: '',
      mentionIds: [],
      lastModifiedBy: bob.pid,
    });
    const del = await waitForEvent(`projects/${P}/tasks/B`, 'comment_deleted');
    expect(del).toMatchObject({ old: null, new: null });
    const saved = await waitFor(
      () => docData(`people/${bob.pid}/deletedComments/${P}__B__top`),
      'deleted text saved',
    );
    expect(saved).toMatchObject({ body: 'hi', commentId: 'top' });
  });
});
