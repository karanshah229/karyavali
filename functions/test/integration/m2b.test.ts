/**
 * M2b end to end on the emulators: Inbox rows and pushes from task, comment
 * and member events (recipients, dedup, merge, P7 switches, collapse ids),
 * the unread counter, dead-token cleanup, dormant sign-up (Inbox backlog, no
 * catch-up push, the assigner is told), reassignPerson, attachments
 * (History, cover, file cleanup) and due reminders. Pushes go to the
 * emulator's `_pushLog` instead of FCM.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { getApps } from 'firebase-admin/app';
import { attachmentStoragePath, buildAttachment, defaultColumns } from '@karyavali/shared';
import { runDueReminders } from '../../src/notify/reminders';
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

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
const P = 'm2bproj';
const T = 'm2btask';

type Row = Record<string, unknown> & { id: string };

async function inbox(pid: string): Promise<Row[]> {
  const snap = await db.collection(`people/${pid}/inbox`).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function waitRow(pid: string, pred: (r: Row) => boolean, what: string): Promise<Row> {
  return waitFor(async () => (await inbox(pid)).find(pred) ?? null, what);
}

async function pushes(token: string): Promise<Record<string, unknown>[]> {
  const snap = await db.collection('_pushLog').where('tokens', 'array-contains', token).get();
  return snap.docs.map((d) => d.data());
}

const unread = async (pid: string) =>
  (await db.doc(`people/${pid}`).get()).get('inboxUnread') as unknown;

function newTask(o: Record<string, unknown> = {}) {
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

const edit = (o: Record<string, unknown>, by = alice.pid) =>
  db.doc(`projects/${P}/tasks/${T}`).update({
    ...o,
    lastModifiedBy: by,
    updatedAt: FieldValue.serverTimestamp(),
  });

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await db.doc(`people/${alice.pid}`).update({ displayName: 'Alice' });
  await waitFor(
    async () => (await db.doc(`peoplePublic/${alice.pid}`).get()).get('displayName') === 'Alice',
    'alice public name',
  );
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
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: alice.pid,
  });
  const member = (role: string, via: string) => ({
    role,
    state: 'active',
    addedBy: alice.pid,
    addedAt: FieldValue.serverTimestamp(),
    via,
  });
  await db.doc(`projects/${P}/members/${alice.pid}`).set(member('owner', 'creator'));
  await db.doc(`projects/${P}/members/${bob.pid}`).set(member('member', 'invite'));
  await waitRow(bob.pid, (r) => r.type === 'added_to_project', 'bob added_to_project');
  await db.doc(`people/${bob.pid}/devices/d1`).set({
    token: 'tok-bob',
    platform: 'android',
    appVersion: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await db.doc(`people/${carol.pid}/devices/d1`).set({
    token: 'dead-carol',
    platform: 'android',
    appVersion: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await db.doc(`people/${alice.pid}/devices/d1`).set({
    token: 'tok-alice',
    platform: 'ios',
    appVersion: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
});

afterAll(async () => {
  await cleanup();
});

describe('Inbox and push', () => {
  it('added to project: Inbox row with role and open task count', async () => {
    const row = await waitRow(bob.pid, (r) => r.type === 'added_to_project', 'added');
    expect(row.actorIds).toEqual([alice.pid]);
    expect(row.meta).toMatchObject({ projectName: 'Home', role: 'member', openTaskCount: 0 });
  });

  it('assigning sends "assigned" to the assignee (not the actor) with a push', async () => {
    await db.doc(`projects/${P}/tasks/${T}`).set(newTask({ assigneeIds: [alice.pid, bob.pid] }));
    const row = await waitRow(bob.pid, (r) => r.type === 'assigned', 'assigned row');
    expect(row).toMatchObject({ projectId: P, taskId: T, mergeable: false, readAt: null });
    expect((row.meta as Record<string, unknown>).taskTitle).toBe('Buy router');
    const push = await waitFor(
      async () =>
        (await pushes('tok-bob')).find((p) => (p.data as { type: string }).type === 'assigned'),
      'assigned push',
    );
    expect(push.notification).toEqual({
      title: 'Alice assigned you a task',
      body: 'Buy router · Home',
    });
    expect(push.data).toMatchObject({ inboxId: row.id, taskId: T, channelId: 'assignments' });
    expect(
      (push.android as { notification: Record<string, unknown> }).notification.tag,
    ).toBeUndefined();
    await waitFor(async () => (await unread(bob.pid)) === 2, 'bob unread 2');
    expect((await inbox(alice.pid)).some((r) => r.type === 'assigned')).toBe(false);
  });

  it('status moves merge into one row; Done sends "Completed" with the status collapse id', async () => {
    await edit({ columnId: 'doing', statusCategory: 'in_progress' });
    await waitRow(bob.pid, (r) => r.type === 'status_moved', 'status row');
    await edit({ columnId: 'done', statusCategory: 'done' });
    const row = await waitRow(bob.pid, (r) => r.type === 'completed', 'completed row');
    expect(row.count).toBe(2);
    expect(row.types).toEqual(['status_moved', 'completed']);
    const push = await waitFor(
      async () =>
        (await pushes('tok-bob')).find((p) => (p.data as { type: string }).type === 'completed'),
      'completed push',
    );
    expect(push.notification).toEqual({ title: 'Alice completed Buy router', body: 'Home' });
    expect((push.android as { notification: { tag: string } }).notification.tag).toBe(
      `status-${T}`,
    );
    expect((push.apns as { headers: Record<string, string> }).headers['apns-collapse-id']).toBe(
      `status-${T}`,
    );
    expect(await unread(bob.pid)).toBe(3);
    await edit({ columnId: 'todo', statusCategory: 'open' });
    await waitFor(
      async () => (await inbox(bob.pid)).find((r) => r.id === row.id && r.count === 3),
      'third merge',
    );
  });

  it('a comment with a mention: "mentioned" for the mentioned, commenter recorded', async () => {
    await db.doc(`projects/${P}/tasks/${T}/comments/c1`).set({
      authorId: bob.pid,
      body: `@{${alice.pid}} please check`,
      parentCommentId: null,
      mentionIds: [alice.pid],
      reactions: {},
      createdAt: FieldValue.serverTimestamp(),
      editedAt: null,
      deletedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: bob.pid,
    });
    const row = await waitRow(alice.pid, (r) => r.type === 'mentioned', 'mention row');
    expect(row.excerpt).toBe('@Alice please check');
    expect(row.commentId).toBe('c1');
    const push = await waitFor(
      async () =>
        (await pushes('tok-alice')).find((p) => (p.data as { type: string }).type === 'mentioned'),
      'mention push',
    );
    expect(push.notification).toEqual({
      title: `${(await db.doc(`peoplePublic/${bob.pid}`).get()).get('phoneMasked') as string} mentioned you`,
      body: 'Buy router: "@Alice please check"',
    });
    expect((push.apns as { payload: { aps: Record<string, unknown> } }).payload.aps).toMatchObject({
      badge: 1,
      threadId: T,
    });
    await waitFor(
      async () =>
        (
          (await db.doc(`projects/${P}/tasks/${T}`).get()).get('commenterIds') as
            string[] | undefined
        )?.includes(bob.pid),
      'commenterIds',
    );
  });

  it('P7 switch off: Inbox still records, no push', async () => {
    await db.doc(`people/${bob.pid}/prefs/main`).set({
      push: { assignments: true, mentions: true, comments: false, status: true, reminders: true },
      reminderLead: '1h',
      timeZone: 'Asia/Kolkata',
      dismissedCards: {},
      updatedAt: FieldValue.serverTimestamp(),
    });
    await db.doc(`projects/${P}/tasks/${T}/comments/c2`).set({
      authorId: alice.pid,
      body: 'Ordered it',
      parentCommentId: null,
      mentionIds: [],
      reactions: {},
      createdAt: FieldValue.serverTimestamp(),
      editedAt: null,
      deletedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });
    const row = await waitRow(
      bob.pid,
      (r) => Array.isArray(r.types) && (r.types as string[]).includes('commented'),
      'commented merged',
    );
    expect(row.excerpt).toBe('Ordered it');
    await new Promise((r) => setTimeout(r, 1500));
    expect(
      (await pushes('tok-bob')).filter((p) => (p.data as { type: string }).type === 'commented'),
    ).toHaveLength(0);
  });

  it('marking rows read keeps the unread counter right', async () => {
    const rows = await inbox(bob.pid);
    await Promise.all(
      rows.map((r) =>
        db.doc(`people/${bob.pid}/inbox/${r.id}`).update({ readAt: FieldValue.serverTimestamp() }),
      ),
    );
    await waitFor(async () => (await unread(bob.pid)) === 0, 'bob unread 0');
    // A new status move after reading starts a new row.
    await edit({ columnId: 'doing', statusCategory: 'in_progress' });
    await waitFor(async () => (await unread(bob.pid)) === 1, 'bob unread 1');
    expect((await inbox(bob.pid)).filter((r) => r.readAt == null)).toHaveLength(1);
  });

  it('dead tokens are removed', async () => {
    await edit({ assigneeIds: [alice.pid, bob.pid, carol.pid] });
    await waitRow(carol.pid, (r) => r.type === 'assigned', 'carol assigned');
    await waitFor(
      async () => (await db.collection(`people/${carol.pid}/devices`).get()).empty,
      'carol device removed',
    );
  });

  it('unassigning: the removed person gets an Inbox-only row; self-unassign tells the creator', async () => {
    await edit({ assigneeIds: [alice.pid, bob.pid] });
    await waitRow(carol.pid, (r) => r.type === 'unassigned', 'unassigned');
    await edit({ assigneeIds: [alice.pid] }, bob.pid);
    await waitRow(alice.pid, (r) => r.type === 'unassigned_self', 'unassigned_self');
    expect(
      (await pushes('tok-alice')).filter(
        (p) => (p.data as { type: string }).type === 'unassigned_self',
      ),
    ).toHaveLength(0);
  });
});

describe('dormant people', () => {
  it('get Inbox rows without pushes; on sign-up the assigner is told, no catch-up push', async () => {
    const phone = nextPhone();
    const { personId: dan } = await alice.call<{ personId: string }>('ensureDormantPerson', {
      phone,
    });
    await edit({ assigneeIds: [alice.pid, dan] });
    await waitRow(dan, (r) => r.type === 'assigned', 'dan assigned');
    await db.doc(`projects/${P}/members/${dan}`).set({
      role: 'member',
      state: 'pending',
      addedBy: alice.pid,
      addedAt: FieldValue.serverTimestamp(),
      via: 'invite',
    });
    await waitRow(dan, (r) => r.type === 'added_to_project', 'dan added');
    await waitFor(async () => (await unread(dan)) === 2, 'dan unread 2');
    const pushCount = (await db.collection('_pushLog').get()).size;

    const user = await signUp(phone);
    expect(user.pid).toBe(dan);
    const joined = await waitRow(alice.pid, (r) => r.type === 'person_joined', 'person_joined');
    expect(joined.actorIds).toEqual([dan]);
    expect(joined.projectId).toBe(P);
    expect(await unread(dan)).toBe(2);
    // At most alice's "joined" push was added (dan has no device, and no catch-up is sent).
    await waitFor(
      async () =>
        (await pushes('tok-alice')).find(
          (p) => (p.data as { type: string }).type === 'person_joined',
        ),
      'joined push',
    );
    expect((await db.collection('_pushLog').get()).size - pushCount).toBe(1);
  });
});

describe('member callables', () => {
  it('leaving tells the owner (Inbox only)', async () => {
    await bob.call('leaveProject', { projectId: P });
    const row = await waitRow(alice.pid, (r) => r.type === 'member_left', 'member_left');
    expect(row.actorIds).toEqual([bob.pid]);
  });
});

describe('reassignPerson', () => {
  it('moves my tasks to the new number with History', async () => {
    await edit({ assigneeIds: [carol.pid] });
    const kept = await alice.call<{ mode: string; toPersonId: string }>('reassignPerson', {
      fromPersonId: carol.pid,
      toPhoneE164: nextPhone(),
      scope: 'keep_history',
    });
    expect(kept.mode).toBe('kept');
    const r = await alice.call<{ mode: string; toPersonId: string; movedOpen: number }>(
      'reassignPerson',
      { fromPersonId: carol.pid, toPhoneE164: nextPhone(), scope: 'all_mine' },
    );
    expect(r.mode).toBe('moved');
    expect(r.movedOpen).toBe(1);
    const task = await waitFor(async () => {
      const d = (await db.doc(`projects/${P}/tasks/${T}`).get()).data();
      return d && (d.assigneeIds as string[]).includes(r.toPersonId) ? d : null;
    }, 'task moved');
    expect(task.assigneeIds).toEqual([r.toPersonId]);
    await waitFor(async () => {
      const snap = await db.collection(`projects/${P}/tasks/${T}/audit`).get();
      return snap.docs.find((d) => d.get('type') === 'person_reassigned') ?? null;
    }, 'person_reassigned History');
    // No "unassigned" row for carol from the move.
    await new Promise((res) => setTimeout(res, 1000));
    expect((await inbox(carol.pid)).filter((x) => x.type === 'unassigned')).toHaveLength(1);
  });

  it('a dormant record I created takes the new number', async () => {
    const { personId: eve } = await alice.call<{ personId: string }>('ensureDormantPerson', {
      phone: nextPhone(),
    });
    const r = await alice.call<{ mode: string; toPersonId: string }>('reassignPerson', {
      fromPersonId: eve,
      toPhoneE164: nextPhone(),
      scope: 'all_mine',
    });
    expect(r).toMatchObject({ mode: 'updated_dormant', toPersonId: eve });
  });
});

describe('attachments', () => {
  it('History, cover name, and file cleanup on delete', async () => {
    const bucket = getStorage(getApps()[0]).bucket(`${PROJECT_ID}.appspot.com`);
    const path = attachmentStoragePath(P, T, 'att1');
    await bucket.file(path).save(Buffer.from('jpeg'), { contentType: 'image/jpeg' });
    const doc = buildAttachment(
      {
        projectId: P,
        taskId: T,
        attachmentId: 'att1',
        uploaderId: alice.pid,
        name: 'photo.jpg',
        mime: 'image/jpeg',
        size: 4,
      },
      FieldValue.serverTimestamp(),
    );
    await db.doc(`projects/${P}/tasks/${T}/attachments/att1`).set(doc);
    const audit = async (type: string) => {
      const snap = await db.collection(`projects/${P}/tasks/${T}/audit`).get();
      return snap.docs.map((d) => d.data()).find((e) => e.type === type) ?? null;
    };
    const added = await waitFor(() => audit('attachment_added'), 'attachment_added');
    expect(added.meta).toMatchObject({ name: 'photo.jpg', attachmentId: 'att1' });

    await edit({ coverAttachmentId: 'att1' });
    const cover = await waitFor(async () => {
      const snap = await db.collection(`projects/${P}/tasks/${T}/audit`).get();
      return (
        snap.docs
          .map((d) => d.data())
          .find((e) => e.field === 'coverAttachmentId' && e.new === 'att1') ?? null
      );
    }, 'cover History');
    expect(cover.meta).toMatchObject({ newName: 'photo.jpg', oldName: null });

    await db.doc(`projects/${P}/tasks/${T}/attachments/att1`).update({
      deletedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: alice.pid,
    });
    await waitFor(() => audit('attachment_removed'), 'attachment_removed');
    await waitFor(
      async () =>
        (await db.doc(`projects/${P}/tasks/${T}`).get()).get('coverAttachmentId') === null,
      'cover cleared',
    );
    await waitFor(async () => !(await bucket.file(path).exists())[0], 'file deleted');
    const cleared = await waitFor(async () => {
      const snap = await db.collection(`projects/${P}/tasks/${T}/audit`).get();
      return (
        snap.docs
          .map((d) => d.data())
          .find((e) => e.field === 'coverAttachmentId' && e.old === 'att1' && e.new === null) ??
        null
      );
    }, 'cover cleared History');
    expect(cleared.meta).toMatchObject({ oldName: 'photo.jpg', newName: null });
  });

  it('a comment with only attachments notifies without an excerpt', async () => {
    const T2 = 'm2bfiles';
    await db.doc(`projects/${P}/tasks/${T2}`).set(newTask({ title: 'Fix tap' }));
    await db.doc(`projects/${P}/tasks/${T2}/comments/f1`).set({
      authorId: bob.pid,
      body: '',
      parentCommentId: null,
      mentionIds: [],
      reactions: {},
      attachmentIds: ['x1'],
      createdAt: FieldValue.serverTimestamp(),
      editedAt: null,
      deletedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
      lastModifiedBy: bob.pid,
    });
    const row = await waitRow(
      alice.pid,
      (r) => r.type === 'commented' && r.taskId === T2,
      'files-only comment row',
    );
    expect(row.excerpt).toBeNull();
    expect(row.commentId).toBe('f1');
  });
});

describe('due reminders', () => {
  it('per-person lead time, once per due date', async () => {
    const now = Date.now();
    const dueMs = now + 30 * 60_000;
    await db.doc(`projects/${P}/tasks/rem1`).set(
      newTask({
        title: 'Pay rent',
        assigneeIds: [bob.pid, alice.pid],
        completion: { mode: 'all', doneBy: { [alice.pid]: 1 } },
        dueAt: new Date(dueMs),
        dueHasTime: true,
      }),
    );
    const sent: unknown[] = [];
    const sender: PushSender = (m) => {
      sent.push(m);
      return Promise.resolve(
        (m as { tokens: string[] }).tokens.map((token) => ({ token, ok: true })),
      );
    };
    // bob: lead 1h (prefs above) -> due now. alice: part done -> nobody else.
    const r = await runDueReminders(db, now, sender);
    expect(r.sent).toBe(1);
    const row = await waitRow(bob.pid, (x) => x.type === 'due_reminder', 'reminder row');
    expect(row.meta).toMatchObject({
      taskTitle: 'Pay rent',
      reminderKind: 'due_at_time',
      dueAtMs: dueMs,
    });
    expect(sent).toHaveLength(1);
    expect((sent[0] as { notification: { title: string } }).notification.title).toMatch(
      /^Pay rent is due at /,
    );
    const task = (await db.doc(`projects/${P}/tasks/rem1`).get()).data();
    expect((task?.remindedFor as Record<string, number>)[bob.pid]).toBe(dueMs);
    const again = await runDueReminders(db, now + 60_000, sender);
    expect(again.sent).toBe(0);
    expect(sent).toHaveLength(1);
  });
});
