/**
 * M2b rules: Inbox (owner-only read, server-written except readAt and the
 * app's own number_changed rows), devices, prefs, saved filters, attachment
 * docs (who may attach, soft delete by uploader or Owner) and comment
 * attachmentIds. The server-only push log is closed.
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
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildAttachment,
  buildDevice,
  buildNewComment,
  buildNumberChangedItem,
  buildPrefs,
  buildSavedFilter,
  defaultColumns,
  numberChangedItemId,
  replaceServerTime,
  setCover,
  setInboxRead,
  setAccountApprover,
  setDefaultProject,
  setTimeStyle,
  setPushPref,
  softDeleteAttachment,
} from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;
const ts = serverTimestamp();
const columns = defaultColumns();

// P: alice owner, bob member, vera viewer. carol is assigned to T1 (task-only); vera is
// assigned to T1 too. mallory has no access.
function taskDoc(o: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Buy router',
    columnId: 'todo',
    statusCategory: 'open',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: ['carol', 'vera'],
    responsibleIds: ['carol', 'vera'],
    completion: { mode: 'any', doneBy: {} },
    creatorId: 'bob',
    archived: false,
    deletedAt: null,
    parentId: null,
    ancestorIds: [],
    checklist: [],
    lastModifiedBy: 'bob',
    ...o,
  };
}

const inboxRow = {
  type: 'assigned',
  types: ['assigned'],
  count: 1,
  mergeable: false,
  projectId: 'P',
  taskId: 'T1',
  commentId: null,
  actorIds: ['bob'],
  excerpt: null,
  groupKey: 'T1_2026-12-05',
  meta: { taskTitle: 'Buy router' },
  last: { type: 'assigned', actorId: 'bob', meta: {} },
  createdAt: new Date(),
  firstAt: new Date(),
  readAt: null,
  eventIds: ['e1'],
};

function attachment(
  id: string,
  by: string,
  o: Partial<Parameters<typeof buildAttachment>[0]> = {},
) {
  return replaceServerTime(
    buildAttachment({
      projectId: 'P',
      taskId: 'T1',
      attachmentId: id,
      uploaderId: by,
      name: 'photo.jpg',
      mime: 'image/jpeg',
      size: 2000,
      width: 100,
      height: 100,
      ...o,
    }),
    ts,
  );
}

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
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'projects/P'), {
      name: 'Home',
      key: 'HOME',
      nextNumber: 3,
      ownerId: 'alice',
      memberIds: ['alice', 'bob', 'vera'],
      columns,
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: 'alice',
    });
    const m = (role: string) => ({ role, state: 'active', addedBy: 'alice', via: 'invite' });
    await setDoc(doc(db, 'projects/P/members/alice'), m('owner'));
    await setDoc(doc(db, 'projects/P/members/bob'), m('member'));
    await setDoc(doc(db, 'projects/P/members/vera'), m('viewer'));
    await setDoc(doc(db, 'projects/P/tasks/T1'), taskDoc());
    await setDoc(doc(db, 'projects/P/tasks/TA'), taskDoc({ archived: true }));
    await setDoc(doc(db, 'projects/P/tasks/T1/attachments/a1'), {
      ...attachment('a1', 'bob'),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, 'people/alice/inbox/i1'), inboxRow);
    await setDoc(doc(db, 'people/alice/inbox/n1'), {
      ...replaceServerTime(
        buildNumberChangedItem({
          personId: 'rajesh',
          contactName: 'Rajesh',
          oldPhoneE164: '+919876543210',
          newPhoneE164: '+919123456789',
          timeZone: 'Asia/Kolkata',
          nowMs: Date.now(),
        }),
        new Date(),
      ),
    });
    await setDoc(doc(db, '_pushLog/x'), { a: 1 });
  });
});

describe('inbox', () => {
  it('only the owner reads, lists and queries it', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/inbox/i1')));
    await assertSucceeds(
      getDocs(query(collection(as('alice'), 'people/alice/inbox'), orderBy('createdAt', 'desc'))),
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(as('alice'), 'people/alice/inbox'),
          where('type', 'in', ['mentioned', 'replied']),
          orderBy('createdAt', 'desc'),
        ),
      ),
    );
    await assertFails(getDoc(doc(as('bob'), 'people/alice/inbox/i1')));
    await assertFails(getDocs(collection(as('bob'), 'people/alice/inbox')));
  });

  it('the owner flips readAt only (now or null)', async () => {
    const ref = doc(as('alice'), 'people/alice/inbox/i1');
    await assertSucceeds(updateDoc(ref, setInboxRead(true, ts)));
    await assertSucceeds(updateDoc(ref, setInboxRead(false, ts)));
    await assertFails(updateDoc(ref, { readAt: new Date(2020, 1, 1) }));
    await assertFails(updateDoc(ref, { readAt: ts, count: 9 }));
    await assertFails(updateDoc(ref, { type: 'mentioned' }));
    await assertFails(updateDoc(ref, { resolvedAt: ts }));
    await assertFails(updateDoc(doc(as('bob'), 'people/alice/inbox/i1'), setInboxRead(true, ts)));
    await assertFails(deleteDoc(ref));
  });

  it('clients create only their own number_changed rows', async () => {
    const row = replaceServerTime(
      buildNumberChangedItem({
        personId: 'rajesh',
        contactName: 'Rajesh',
        oldPhoneE164: '+919876543210',
        newPhoneE164: '+919000000001',
        timeZone: 'Asia/Kolkata',
        nowMs: Date.now(),
      }),
      ts,
    );
    const id = numberChangedItemId('rajesh', '+919000000001');
    await assertSucceeds(setDoc(doc(as('alice'), `people/alice/inbox/${id}`), row));
    await assertFails(setDoc(doc(as('bob'), `people/alice/inbox/${id}x`), row));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/inbox/other'), row));
    await assertFails(
      setDoc(doc(as('alice'), `people/alice/inbox/${id}y`), { ...row, type: 'assigned' }),
    );
    await assertFails(
      setDoc(doc(as('alice'), `people/alice/inbox/${id}z`), { ...inboxRow, createdAt: ts }),
    );
    await assertFails(
      setDoc(doc(as('alice'), `people/alice/inbox/${id}w`), { ...row, readAt: ts }),
    );
  });

  it('number_changed rows can be resolved', async () => {
    const ref = doc(as('alice'), 'people/alice/inbox/n1');
    await assertSucceeds(updateDoc(ref, { resolvedAt: ts, readAt: ts }));
    await assertFails(updateDoc(ref, { meta: { personId: 'x' } }));
  });

  it('the push log is server-only', async () => {
    await assertFails(getDoc(doc(as('alice'), '_pushLog/x')));
    await assertFails(setDoc(doc(as('alice'), '_pushLog/y'), { a: 1 }));
  });
});

describe('phone contacts for the web app', () => {
  it('owner only, a list with a server time', async () => {
    const path = 'people/alice/phoneContacts/d1';
    const ok = {
      people: [{ name: 'Ravi', phoneE164: '+919000000002' }],
      updatedAt: serverTimestamp(),
    };
    await assertSucceeds(setDoc(doc(as('alice'), path), ok));
    await assertSucceeds(getDoc(doc(as('alice'), path)));
    await assertFails(getDoc(doc(as('bob'), path)));
    await assertFails(setDoc(doc(as('bob'), path), ok));
    await assertFails(setDoc(doc(as('alice'), path), { ...ok, people: 'x' }));
    await assertFails(setDoc(doc(as('alice'), path), { ...ok, extra: 1 }));
    await assertFails(setDoc(doc(as('alice'), path), { ...ok, updatedAt: new Date(0) }));
    await assertSucceeds(deleteDoc(doc(as('alice'), path)));
  });
});

describe('devices, prefs, saved filters', () => {
  it('devices: owner only, validated', async () => {
    const d = replaceServerTime(buildDevice({ token: 'tok', platform: 'android' }), ts);
    await assertSucceeds(setDoc(doc(as('alice'), 'people/alice/devices/d1'), d));
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/devices/d1')));
    await assertSucceeds(deleteDoc(doc(as('alice'), 'people/alice/devices/d1')));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/devices/d2'), d));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/devices/d1')));
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/devices/d3'), { ...d, platform: 'windows' }),
    );
    await assertFails(setDoc(doc(as('alice'), 'people/alice/devices/d4'), { ...d, token: '' }));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/devices/d5'), { ...d, extra: 1 }));
  });

  it('prefs: only prefs/main, owner only, validated', async () => {
    const p = replaceServerTime(buildPrefs({ timeZone: 'Asia/Kolkata' }), ts);
    const ref = doc(as('alice'), 'people/alice/prefs/main');
    await assertSucceeds(setDoc(ref, p));
    await assertSucceeds(
      setDoc(ref, replaceServerTime(setPushPref('status', false), ts), { merge: true }),
    );
    await assertSucceeds(updateDoc(ref, { reminderLead: '1d', updatedAt: ts }));
    await assertSucceeds(getDoc(ref));
    await assertFails(updateDoc(ref, { reminderLead: '2h' }));
    await assertFails(updateDoc(ref, { 'push.status': 'no' }));
    await assertFails(updateDoc(ref, { 'push.digest': true }));
    await assertFails(updateDoc(ref, { timeZone: '' }));
    // KD-94: the approver of everything alice owns.
    await assertSucceeds(setDoc(ref, setAccountApprover('bob', ts), { merge: true }));
    await assertSucceeds(updateDoc(ref, { reminderLead: '1h', updatedAt: ts }));
    await assertSucceeds(setDoc(ref, setAccountApprover(null, ts), { merge: true }));
    await assertFails(updateDoc(ref, { approver: '' }));
    await assertFails(updateDoc(ref, { approver: 'a/b' }));
    await assertFails(updateDoc(ref, { approver: 7 }));
    await assertFails(updateDoc(doc(as('bob'), 'people/alice/prefs/main'), { approver: 'bob' }));
    // KD-101: the Default project, next to every other setting; an app that doesn't know it can
    // still save its own.
    await assertSucceeds(setDoc(ref, setDefaultProject('garden', ts), { merge: true }));
    await assertSucceeds(updateDoc(ref, { reminderLead: '1d', updatedAt: ts }));
    await assertSucceeds(setDoc(ref, setDefaultProject(null, ts), { merge: true }));
    await assertFails(updateDoc(ref, { defaultProject: '' }));
    await assertFails(updateDoc(ref, { defaultProject: 'a/b' }));
    await assertFails(updateDoc(ref, { defaultProject: 'x'.repeat(201) }));
    await assertFails(updateDoc(ref, { defaultProject: 7 }));
    await assertFails(
      updateDoc(doc(as('bob'), 'people/alice/prefs/main'), { defaultProject: 'garden' }),
    );
    // KD-98: how times are shown; also here an app that doesn't know it can still save its own.
    await assertSucceeds(setDoc(ref, setTimeStyle('date', ts), { merge: true }));
    await assertSucceeds(updateDoc(ref, { reminderLead: '1h', updatedAt: ts }));
    await assertSucceeds(setDoc(ref, setTimeStyle('ago', ts), { merge: true }));
    for (const timeStyle of ['', 'clock', 7, null])
      await assertFails(updateDoc(ref, { timeStyle }));
    await assertFails(updateDoc(doc(as('bob'), 'people/alice/prefs/main'), { timeStyle: 'date' }));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/prefs/other'), p));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/prefs/main'), p));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/prefs/main')));
    await assertFails(deleteDoc(ref));
  });

  it('saved filters: owner only, per place, validated', async () => {
    const f = replaceServerTime(
      buildSavedFilter({
        name: 'Mine',
        scope: 'project',
        projectId: 'P',
        query: { mine: true },
        existing: [],
      }),
      ts,
    );
    const ref = doc(as('alice'), 'people/alice/savedFilters/f1');
    await assertSucceeds(setDoc(ref, f));
    await assertSucceeds(updateDoc(ref, { name: 'Renamed', updatedAt: ts }));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(deleteDoc(ref));
    await assertSucceeds(
      setDoc(doc(as('alice'), 'people/alice/savedFilters/f2'), {
        ...f,
        scope: 'my_tasks',
        projectId: null,
      }),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/savedFilters/f3'), { ...f, projectId: null }),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/savedFilters/f4'), { ...f, scope: 'my_tasks' }),
    );
    await assertFails(setDoc(doc(as('alice'), 'people/alice/savedFilters/f5'), { ...f, name: '' }));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/savedFilters/f6'), f));
  });

  it('saved filters: order (F-5d) and the Projects list place (F-5k)', async () => {
    const f = replaceServerTime(
      buildSavedFilter({
        name: 'Mine',
        scope: 'project',
        projectId: 'P',
        query: { mine: true },
        existing: [],
      }),
      ts,
    );
    const ref = (id: string) => doc(as('alice'), `people/alice/savedFilters/${id}`);
    expect(f.order).toBe(0);
    await assertSucceeds(setDoc(ref('o1'), f));
    await assertSucceeds(updateDoc(ref('o1'), { order: 3, updatedAt: ts }));
    // Filters saved before ordering have no `order` and stay valid.
    const legacy: Record<string, unknown> = { ...f };
    delete legacy.order;
    await assertSucceeds(setDoc(ref('o2'), legacy));
    await assertSucceeds(updateDoc(ref('o2'), { name: 'Old', updatedAt: ts }));
    await assertFails(updateDoc(ref('o1'), { order: -1, updatedAt: ts }));
    await assertFails(updateDoc(ref('o1'), { order: 1.5, updatedAt: ts }));
    await assertFails(updateDoc(ref('o1'), { order: '2', updatedAt: ts }));
    await assertFails(updateDoc(ref('o1'), { order: 1001, updatedAt: ts }));
    const views = replaceServerTime(
      buildSavedFilter({ name: 'Views', scope: 'projects', query: {}, existing: [] }),
      ts,
    );
    await assertSucceeds(setDoc(ref('p1'), views));
    // F-5k: the Projects list's own filters.
    await assertSucceeds(
      setDoc(ref('p4'), {
        ...views,
        query: { projectKinds: ['shared', 'solo'], due: ['overdue'], mine: true, sort: 'name' },
      }),
    );
    await assertFails(setDoc(ref('p5'), { ...views, query: { projectKinds: ['team'] } }));
    await assertFails(setDoc(ref('p6'), { ...views, query: { projectKinds: 'shared' } }));
    await assertFails(setDoc(ref('p2'), { ...views, projectId: 'P' }));
    await assertFails(setDoc(ref('p3'), { ...views, scope: 'everything' }));
  });

  it('saved filters: the query has only known keys with valid shapes', async () => {
    const base = replaceServerTime(
      buildSavedFilter({
        name: 'All',
        scope: 'project',
        projectId: 'P',
        query: {
          sort: 'dueAt:desc',
          group: 'tag',
          statusTypes: ['open', 'in_progress'],
          priorities: ['high', 'none'],
          due: ['today'],
          tagIds: ['t1'],
          assigneeIds: ['bob'],
          creatorIds: ['alice'],
          mine: true,
          blockedOnly: true,
          waitingForApproval: true,
          quick: ['overdue', 'dueSoon', 'high'],
        },
        existing: [],
      }),
      ts,
    );
    const mine = replaceServerTime(
      buildSavedFilter({
        name: 'My view',
        scope: 'my_tasks',
        query: { sort: 'priority', groupBy: 'project', showCompleted: true, projectIds: ['P'] },
        existing: [],
      }),
      ts,
    );
    const ref = (id: string) => doc(as('alice'), `people/alice/savedFilters/${id}`);
    await assertSucceeds(setDoc(ref('q1'), base));
    await assertSucceeds(setDoc(ref('q2'), mine));
    const bad: Record<string, unknown>[] = [
      { extra: true },
      { quick: ['soon'] },
      { quick: 'overdue' },
      { priorities: ['critical'] },
      { statusTypes: ['blocked'] },
      { due: ['tomorrow'] },
      { groupBy: 'status' },
      { showCompleted: 'yes' },
      { mine: 1 },
      { sort: 'x'.repeat(41) },
      { tagIds: Array.from({ length: 51 }, (_, i) => `t${i}`) },
      { projectIds: 'P' },
    ];
    for (const [i, q] of bad.entries())
      await assertFails(setDoc(ref(`bad${i}`), { ...base, query: { ...base.query, ...q } }));
    await assertFails(updateDoc(ref('q1'), { 'query.extra': 1, updatedAt: ts }));
    await assertSucceeds(updateDoc(ref('q1'), { query: { quick: ['high'] }, updatedAt: ts }));
  });
});

describe('attachments', () => {
  it('readable like the task', async () => {
    for (const p of ['alice', 'bob', 'vera', 'carol'])
      await assertSucceeds(getDoc(doc(as(p), 'projects/P/tasks/T1/attachments/a1')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/tasks/T1/attachments/a1')));
  });

  it('Owners and Members attach; assignees only in a comment; never Viewers or outsiders', async () => {
    const path = (id: string) => `projects/P/tasks/T1/attachments/${id}`;
    await assertSucceeds(setDoc(doc(as('bob'), path('b1')), attachment('b1', 'bob')));
    await assertSucceeds(setDoc(doc(as('alice'), path('b2')), attachment('b2', 'alice')));
    await assertFails(setDoc(doc(as('carol'), path('b3')), attachment('b3', 'carol')));
    await assertSucceeds(
      setDoc(doc(as('carol'), path('b4')), attachment('b4', 'carol', { commentId: 'c9' })),
    );
    await assertSucceeds(
      setDoc(doc(as('vera'), path('b5')), attachment('b5', 'vera', { commentId: 'c9' })),
    );
    await assertFails(
      setDoc(doc(as('mallory'), path('b6')), attachment('b6', 'mallory', { commentId: 'c9' })),
    );
    // Someone else as uploader, wrong path, video, too big.
    await assertFails(setDoc(doc(as('bob'), path('b7')), attachment('b7', 'alice')));
    await assertFails(
      setDoc(doc(as('bob'), path('b8')), { ...attachment('b8', 'bob'), storagePath: 'x/y' }),
    );
    await assertFails(
      setDoc(doc(as('bob'), path('b9')), {
        ...attachment('b9', 'bob', { mime: 'application/pdf', name: 'a.pdf' }),
        mime: 'video/mp4',
      }),
    );
    await assertFails(
      setDoc(doc(as('bob'), path('b10')), { ...attachment('b10', 'bob'), size: 11 * 1024 * 1024 }),
    );
    // Archived task: no new attachments.
    await assertFails(
      setDoc(
        doc(as('bob'), 'projects/P/tasks/TA/attachments/x1'),
        replaceServerTime(
          buildAttachment({
            projectId: 'P',
            taskId: 'TA',
            attachmentId: 'x1',
            uploaderId: 'bob',
            name: 'a.pdf',
            mime: 'application/pdf',
            size: 5,
          }),
          ts,
        ),
      ),
    );
  });

  it('soft delete by the uploader or the Owner only', async () => {
    const path = 'projects/P/tasks/T1/attachments/a1';
    await assertFails(
      updateDoc(doc(as('vera'), path), softDeleteAttachment({ deletedAt: null }, 'vera', ts)),
    );
    await assertFails(
      updateDoc(doc(as('carol'), path), softDeleteAttachment({ deletedAt: null }, 'carol', ts)),
    );
    await assertSucceeds(
      updateDoc(doc(as('alice'), path), softDeleteAttachment({ deletedAt: null }, 'alice', ts)),
    );
    await assertFails(deleteDoc(doc(as('alice'), path)));
  });

  it('the uploader may fill in size and thumbnail, nothing else', async () => {
    const ref = doc(as('bob'), 'projects/P/tasks/T1/attachments/a1');
    await assertSucceeds(
      updateDoc(ref, { width: 300, height: 200, lastModifiedBy: 'bob', updatedAt: ts }),
    );
    await assertFails(updateDoc(ref, { name: 'x.jpg', lastModifiedBy: 'bob', updatedAt: ts }));
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P/tasks/T1/attachments/a1'), {
        width: 1,
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
  });

  it('voice notes carry their length, at most 5 minutes (KD-87)', async () => {
    const path = (id: string) => `projects/P/tasks/T1/attachments/${id}`;
    const voice = (id: string, o: object = {}, by = 'bob') => ({
      ...attachment(id, by, {
        name: 'Voice note.m4a',
        mime: 'audio/mp4',
        durationMs: 23_000,
        ...(by === 'carol' ? { commentId: 'c9' } : {}),
      }),
      ...o,
    });
    const write = (id: string, data: object, by = 'bob') => setDoc(doc(as(by), path(id)), data);
    await assertSucceeds(write('v1', voice('v1')));
    await assertSucceeds(write('v2', voice('v2', {}, 'carol'), 'carol'));
    await assertSucceeds(write('v3', voice('v3', { durationMs: 300_000 })));
    for (const durationMs of [0, -1, 300_001, 1.5, '23', null])
      await assertFails(write('v4', voice('v4', { durationMs })));
    await assertFails(write('v5', { ...attachment('v5', 'bob'), durationMs: 23_000 }));
    // The length is part of what was sent: nobody changes it later.
    await assertFails(
      updateDoc(doc(as('bob'), path('v1')), {
        durationMs: 1000,
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
  });

  it('cover: editors set it on the task, assignees cannot', async () => {
    const cover = setCover({ id: 'a1', mime: 'image/jpeg', deletedAt: null }, 'bob', ts);
    await assertSucceeds(updateDoc(doc(as('bob'), 'projects/P/tasks/T1'), cover));
    await assertFails(
      updateDoc(doc(as('carol'), 'projects/P/tasks/T1'), setCover(null, 'carol', ts)),
    );
  });

  it('comments carry up to 4 attachment ids, not editable afterwards', async () => {
    const c = replaceServerTime(
      buildNewComment({ authorId: 'carol', body: 'see', attachmentIds: ['a1'] }),
      ts,
    );
    await assertSucceeds(setDoc(doc(as('carol'), 'projects/P/tasks/T1/comments/k1'), c));
    await assertFails(
      setDoc(doc(as('carol'), 'projects/P/tasks/T1/comments/k2'), {
        ...c,
        attachmentIds: ['1', '2', '3', '4', '5'],
      }),
    );
    await assertFails(
      updateDoc(doc(as('carol'), 'projects/P/tasks/T1/comments/k1'), {
        attachmentIds: ['a1', 'a2'],
        lastModifiedBy: 'carol',
        updatedAt: ts,
      }),
    );
  });

  it('a comment may have only attachments (empty text), never neither', async () => {
    const path = (id: string) => `projects/P/tasks/T1/comments/${id}`;
    const onlyFiles = replaceServerTime(
      buildNewComment({ authorId: 'carol', body: '', attachmentIds: ['a1'] }),
      ts,
    );
    await assertSucceeds(setDoc(doc(as('carol'), path('e1')), onlyFiles));
    await assertFails(setDoc(doc(as('carol'), path('e2')), { ...onlyFiles, attachmentIds: [] }));
    const noFiles: Record<string, unknown> = { ...onlyFiles };
    delete noFiles.attachmentIds;
    await assertFails(setDoc(doc(as('carol'), path('e3')), noFiles));
    // Editing: text may be emptied only on a comment with attachments.
    await assertSucceeds(
      updateDoc(doc(as('carol'), path('e1')), {
        body: 'now with text',
        editedAt: ts,
        updatedAt: ts,
        lastModifiedBy: 'carol',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(as('carol'), path('e1')), {
        body: '',
        editedAt: ts,
        updatedAt: ts,
        lastModifiedBy: 'carol',
      }),
    );
    const withText = replaceServerTime(buildNewComment({ authorId: 'carol', body: 'hi' }), ts);
    await assertSucceeds(setDoc(doc(as('carol'), path('e4')), withText));
    await assertFails(
      updateDoc(doc(as('carol'), path('e4')), {
        body: '',
        editedAt: ts,
        updatedAt: ts,
        lastModifiedBy: 'carol',
      }),
    );
  });
});
