/**
 * M3 rules: Linked tasks (create checks access to the original, holder writes
 * limited to placement / archive / remove, category kept while live), Make a
 * copy (copyOf must be readable, create-only), tombstones after a move (never
 * edited), time entries, repeats, floating dates, daily summary prefs,
 * groups, and no relations or attachments on Linked tasks.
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
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  buildAttachment,
  buildGroup,
  buildMirror,
  buildNewComment,
  buildRecurrence,
  buildRelation,
  buildTimeLog,
  dateOnlyInstantMs,
  defaultColumns,
  deleteTimeLog,
  editTimeLog,
  markSeen,
  mirrorDocId,
  placeMirror,
  presetRule,
  removeMirror,
  replaceServerTime,
  setDigest,
  setMirrorArchived,
  setRepeat,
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
const TODAY = '2026-12-05';

// P (original's project): alice owner, bob member, vera viewer. carol is assigned to T1.
// H (holder): bob owner, dave member, vera viewer. V: vera owner. C: carol owner.
// Q: mallory owner (can't see T1).
function project(ownerId: string, memberIds: string[]) {
  return {
    name: 'Proj',
    key: 'PRJ',
    nextNumber: 3,
    ownerId,
    memberIds,
    columns,
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    lastModifiedBy: ownerId,
  };
}

function taskDoc(o: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Buy router',
    columnId: 'doing',
    statusCategory: 'in_progress',
    order: 'a0',
    priority: null,
    tagIds: [],
    assigneeIds: ['carol'],
    responsibleIds: ['carol'],
    completion: { mode: 'any', doneBy: {} },
    creatorId: 'alice',
    archived: false,
    deletedAt: null,
    parentId: null,
    ancestorIds: [],
    checklist: [],
    lastModifiedBy: 'alice',
    ...o,
  };
}

function mirrorFor(actorId: string, holderProjectId: string, sourceTaskId = 'T1') {
  return replaceServerTime(
    buildMirror({
      holderProjectId,
      holderProject: { columns },
      source: { projectId: 'P', taskId: sourceTaskId },
      sourceTask: {
        title: 'Buy router',
        columnId: 'doing',
        statusCategory: 'in_progress',
        number: 1,
      },
      sourceProject: { name: 'Proj', key: 'PRJ', columns },
      order: 'a0',
      actorId,
    }),
    ts,
  );
}

const MID = mirrorDocId('P', 'T1');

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
    const m = (role: string) => ({ role, state: 'active', addedBy: 'x', via: 'invite' });
    const seed: [string, string, [string, string][]][] = [
      [
        'P',
        'alice',
        [
          ['alice', 'owner'],
          ['bob', 'member'],
          ['vera', 'viewer'],
        ],
      ],
      [
        'H',
        'bob',
        [
          ['bob', 'owner'],
          ['dave', 'member'],
          ['vera', 'viewer'],
        ],
      ],
      ['V', 'vera', [['vera', 'owner']]],
      ['C', 'carol', [['carol', 'owner']]],
      ['Q', 'mallory', [['mallory', 'owner']]],
    ];
    for (const [id, owner, members] of seed) {
      await setDoc(
        doc(db, `projects/${id}`),
        project(
          owner,
          members.map(([p]) => p),
        ),
      );
      for (const [p, role] of members)
        await setDoc(doc(db, `projects/${id}/members/${p}`), m(role));
    }
    await setDoc(doc(db, 'projects/P/tasks/T1'), taskDoc());
    await setDoc(
      doc(db, 'projects/P/tasks/T2'),
      taskDoc({ assigneeIds: [], responsibleIds: ['alice'] }),
    );
    await setDoc(doc(db, `projects/H/tasks/${MID}`), {
      ...mirrorFor('bob', 'H').task,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, 'projects/H/tasks/mirror_P__T2'), {
      ...mirrorFor('bob', 'H', 'T2').task,
      linkState: 'frozen',
      frozenReason: 'deleted',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, 'projects/P/tasks/OLD'), {
      ...taskDoc(),
      movedTo: { projectId: 'H', taskId: 'OLD' },
      deletedAt: new Date(),
    });
    await setDoc(doc(db, 'projects/P/tasks/T1/timeLogs/l1'), {
      ...replaceServerTime(
        buildTimeLog({ personId: 'carol', minutes: 30, workDate: TODAY, todayKey: TODAY }),
        new Date(),
      ),
    });
  });
});

describe('Linked tasks: create', () => {
  it('an Owner/Member of the holder who can read the original adds it (offline-safe id)', async () => {
    await assertSucceeds(
      setDoc(doc(as('carol'), `projects/C/tasks/${MID}`), mirrorFor('carol', 'C').task),
    );
    // A Viewer of the original adds it into a project where they are Owner.
    await assertSucceeds(
      setDoc(doc(as('vera'), `projects/V/tasks/${MID}`), mirrorFor('vera', 'V').task),
    );
  });
  it('refuses: no access to the original, Viewer of the holder, wrong id, own project', async () => {
    await assertFails(
      setDoc(doc(as('mallory'), `projects/Q/tasks/${MID}`), mirrorFor('mallory', 'Q').task),
    );
    await assertFails(
      setDoc(doc(as('vera'), `projects/H/tasks/mirror_P__T2`), mirrorFor('vera', 'H', 'T2').task),
    );
    await assertFails(
      setDoc(doc(as('carol'), 'projects/C/tasks/other'), mirrorFor('carol', 'C').task),
    );
    const own = { ...mirrorFor('alice', 'X').task };
    await assertFails(setDoc(doc(as('alice'), `projects/P/tasks/${MID}`), own));
  });
  it('refuses shared fields on the doc, a Linked task of a Linked task, and a wrong category', async () => {
    const base = mirrorFor('carol', 'C').task;
    for (const bad of [
      { assigneeIds: ['carol'] },
      { tagIds: ['t'] },
      { priority: 'high' },
      { dueAt: new Date() },
      { statusCategory: 'done', columnId: 'done' },
      { linkState: 'frozen' },
    ])
      await assertFails(setDoc(doc(as('carol'), `projects/C/tasks/${MID}`), { ...base, ...bad }));
    // Category fallback: original In progress, holder status Not started is allowed.
    await assertSucceeds(
      setDoc(doc(as('carol'), `projects/C/tasks/${MID}`), {
        ...base,
        columnId: 'todo',
        statusCategory: 'open',
      }),
    );
    const ofMirror = {
      ...mirrorFor('bob', 'Q').task,
      source: { projectId: 'H', taskId: MID },
    };
    await assertFails(setDoc(doc(as('bob'), `projects/V/tasks/mirror_H__${MID}`), ofMirror));
  });
  it('a normal task cannot carry Linked task fields', async () => {
    const t = {
      ...taskDoc({
        creatorId: 'bob',
        lastModifiedBy: 'bob',
        assigneeIds: [],
        responsibleIds: ['bob'],
      }),
    };
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/tasks/N1'), {
        ...t,
        source: { projectId: 'H', taskId: 'x' },
      }),
    );
    await assertSucceeds(setDoc(doc(as('bob'), 'projects/P/tasks/N2'), t));
  });
});

describe('Linked tasks: holder writes', () => {
  const live = { linkState: 'live' as const, snapshot: { statusCategory: 'in_progress' as const } };
  it('placement within the allowed type, archive, remove (Owner and Members)', async () => {
    await assertSucceeds(
      updateDoc(
        doc(as('dave'), `projects/H/tasks/${MID}`),
        placeMirror(
          {
            holderProject: { columns },
            mirror: live,
            columnId: 'doing',
            order: 'b',
            actorId: 'dave',
          },
          ts,
        ),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(as('dave'), `projects/H/tasks/${MID}`), setMirrorArchived('dave', true, ts)),
    );
    await assertSucceeds(
      updateDoc(doc(as('bob'), `projects/H/tasks/${MID}`), removeMirror('bob', ts)),
    );
  });
  it('refuses another type while live, shared fields, and Viewers', async () => {
    await assertFails(
      updateDoc(doc(as('dave'), `projects/H/tasks/${MID}`), {
        columnId: 'done',
        statusCategory: 'done',
        lastModifiedBy: 'dave',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(doc(as('dave'), `projects/H/tasks/${MID}`), {
        title: 'x',
        lastModifiedBy: 'dave',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(doc(as('dave'), `projects/H/tasks/${MID}`), {
        linkState: 'frozen',
        lastModifiedBy: 'dave',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(doc(as('vera'), `projects/H/tasks/${MID}`), setMirrorArchived('vera', true, ts)),
    );
  });
  it('a stopped Linked task may sit in any status', async () => {
    await assertSucceeds(
      updateDoc(doc(as('dave'), 'projects/H/tasks/mirror_P__T2'), {
        columnId: 'done',
        statusCategory: 'done',
        lastModifiedBy: 'dave',
        updatedAt: ts,
      }),
    );
  });
  it('no relations, attachments or time entries on a Linked task; comments are fine', async () => {
    const { id, relation } = buildRelation(
      {
        projectId: 'H',
        taskId: MID,
        type: 'relates_to',
        otherProjectId: 'P',
        otherTaskId: 'T2',
        actorId: 'bob',
      },
      ts,
    );
    await assertFails(setDoc(doc(as('bob'), `projects/H/tasks/${MID}/links/${id}`), relation));
    const att = replaceServerTime(
      buildAttachment({
        projectId: 'H',
        taskId: MID,
        attachmentId: 'a1',
        uploaderId: 'bob',
        name: 'p.jpg',
        mime: 'image/jpeg',
        size: 10,
      }),
      ts,
    );
    await assertFails(setDoc(doc(as('bob'), `projects/H/tasks/${MID}/attachments/a1`), att));
    await assertFails(
      setDoc(
        doc(as('bob'), `projects/H/tasks/${MID}/timeLogs/x`),
        buildTimeLog({ personId: 'bob', minutes: 5, workDate: TODAY, todayKey: TODAY }, ts),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(as('dave'), `projects/H/tasks/${MID}/comments/c1`),
        replaceServerTime(buildNewComment({ authorId: 'dave', body: 'Ping' }), ts),
      ),
    );
  });
});

describe('Make a copy and tombstones', () => {
  const copy = (o: Record<string, unknown>) =>
    taskDoc({
      creatorId: 'bob',
      lastModifiedBy: 'bob',
      assigneeIds: [],
      responsibleIds: ['bob'],
      ...o,
    });
  it('copyOf must name a task the caller can read, and is create-only', async () => {
    await assertSucceeds(
      setDoc(
        doc(as('bob'), 'projects/H/tasks/CP1'),
        copy({ copyOf: { projectId: 'P', taskId: 'T1' } }),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('mallory'), 'projects/Q/tasks/CP2'),
        copy({
          creatorId: 'mallory',
          lastModifiedBy: 'mallory',
          responsibleIds: ['mallory'],
          copyOf: { projectId: 'P', taskId: 'T1' },
        }),
      ),
    );
    await assertFails(
      updateDoc(doc(as('bob'), 'projects/H/tasks/CP1'), {
        copyOf: { projectId: 'P', taskId: 'T2' },
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
  });
  it('a tombstone is never edited, restored, commented or logged on', async () => {
    await assertSucceeds(getDoc(doc(as('carol'), 'projects/P/tasks/OLD')));
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P/tasks/OLD'), {
        title: 'x',
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P/tasks/OLD'), {
        deletedAt: null,
        deletedWith: null,
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
    await assertFails(
      setDoc(
        doc(as('alice'), 'projects/P/tasks/OLD/comments/c1'),
        replaceServerTime(buildNewComment({ authorId: 'alice', body: 'x' }), ts),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('carol'), 'projects/P/tasks/OLD/timeLogs/x'),
        buildTimeLog({ personId: 'carol', minutes: 5, workDate: TODAY, todayKey: TODAY }, ts),
      ),
    );
  });
});

describe('time spent', () => {
  const log = (by: string, o: Record<string, unknown> = {}) => ({
    ...buildTimeLog({ personId: by, minutes: 45, workDate: TODAY, todayKey: TODAY }, ts),
    ...o,
  });
  it('editors and assignees log their own entries', async () => {
    await assertSucceeds(setDoc(doc(as('bob'), 'projects/P/tasks/T1/timeLogs/b1'), log('bob')));
    await assertSucceeds(setDoc(doc(as('carol'), 'projects/P/tasks/T1/timeLogs/c1'), log('carol')));
    await assertFails(setDoc(doc(as('vera'), 'projects/P/tasks/T1/timeLogs/v1'), log('vera')));
    await assertFails(
      setDoc(doc(as('mallory'), 'projects/P/tasks/T1/timeLogs/m1'), log('mallory')),
    );
    await assertFails(
      setDoc(
        doc(as('bob'), 'projects/P/tasks/T1/timeLogs/b2'),
        log('carol', { lastModifiedBy: 'bob' }),
      ),
    );
    // One entry may be up to 7 days (D10b): 1 day = 24 h.
    await assertSucceeds(
      setDoc(doc(as('bob'), 'projects/P/tasks/T1/timeLogs/b4'), log('bob', { minutes: 1441 })),
    );
    await assertSucceeds(
      setDoc(doc(as('bob'), 'projects/P/tasks/T1/timeLogs/b5'), log('bob', { minutes: 10080 })),
    );
    const noDate: Record<string, unknown> = log('bob');
    delete noDate.workDate;
    await assertFails(setDoc(doc(as('bob'), 'projects/P/tasks/T1/timeLogs/b6'), noDate));
    for (const bad of [
      { minutes: 0 },
      { minutes: 10081 },
      { minutes: 1.5 },
      { workDate: '5 Dec' },
      { note: 'x'.repeat(201) },
      { extra: 1 },
    ])
      await assertFails(setDoc(doc(as('bob'), 'projects/P/tasks/T1/timeLogs/b3'), log('bob', bad)));
  });
  it('only the author edits and soft-deletes; reads follow the task', async () => {
    await assertSucceeds(getDoc(doc(as('vera'), 'projects/P/tasks/T1/timeLogs/l1')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/tasks/T1/timeLogs/l1')));
    await assertSucceeds(
      updateDoc(
        doc(as('carol'), 'projects/P/tasks/T1/timeLogs/l1'),
        editTimeLog('carol', { minutes: 60 }, TODAY, ts),
      ),
    );
    await assertFails(
      updateDoc(
        doc(as('alice'), 'projects/P/tasks/T1/timeLogs/l1'),
        editTimeLog('alice', { minutes: 60 }, TODAY, ts),
      ),
    );
    await assertFails(
      updateDoc(doc(as('carol'), 'projects/P/tasks/T1/timeLogs/l1'), {
        personId: 'bob',
        lastModifiedBy: 'carol',
        updatedAt: ts,
      }),
    );
    await assertSucceeds(
      updateDoc(doc(as('carol'), 'projects/P/tasks/T1/timeLogs/l1'), deleteTimeLog('carol', ts)),
    );
    await assertFails(deleteDoc(doc(as('carol'), 'projects/P/tasks/T1/timeLogs/l1')));
  });
});

describe('repeats and floating dates', () => {
  const due = { dueAtMs: dateOnlyInstantMs(TODAY), dueHasTime: false, dueDate: TODAY };
  const rec = buildRecurrence({
    rule: presetRule('weekly', due, 'Asia/Kolkata'),
    due,
    seriesId: 'T2',
  });
  it('editors set a valid repeat; assignees and bad shapes are refused', async () => {
    await assertSucceeds(
      updateDoc(doc(as('bob'), 'projects/P/tasks/T2'), setRepeat('bob', rec, ts)),
    );
    await assertFails(
      updateDoc(
        doc(as('bob'), 'projects/P/tasks/T2'),
        setRepeat('bob', { ...rec, freq: 'hourly' as never }, ts),
      ),
    );
    await assertFails(
      updateDoc(
        doc(as('bob'), 'projects/P/tasks/T2'),
        setRepeat('bob', { ...rec, interval: 0 }, ts),
      ),
    );
    await assertFails(
      updateDoc(
        doc(as('bob'), 'projects/P/tasks/T2'),
        setRepeat('bob', { ...rec, byWeekday: [] }, ts),
      ),
    );
    await assertFails(
      updateDoc(doc(as('carol'), 'projects/P/tasks/T1'), setRepeat('carol', rec, ts)),
    );
  });
  it('dueDate is YYYY-MM-DD or null', async () => {
    await assertSucceeds(
      updateDoc(doc(as('bob'), 'projects/P/tasks/T2'), {
        dueDate: TODAY,
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(doc(as('bob'), 'projects/P/tasks/T2'), {
        dueDate: '5/12/2026',
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
  });
});

describe('prefs and groups', () => {
  it('daily summary and the one-time warning flag are validated', async () => {
    await assertSucceeds(
      setDoc(
        doc(as('alice'), 'people/alice/prefs/main'),
        setDigest({ enabled: true, time: '07:30' }, ts),
        { merge: true },
      ),
    );
    await assertSucceeds(
      setDoc(doc(as('alice'), 'people/alice/prefs/main'), markSeen('linkedTaskWarning', ts), {
        merge: true,
      }),
    );
    await assertFails(
      setDoc(
        doc(as('alice'), 'people/alice/prefs/main'),
        { digest: { enabled: true, time: '7:30' } },
        { merge: true },
      ),
    );
    await assertFails(
      setDoc(
        doc(as('alice'), 'people/alice/prefs/main'),
        { digest: { enabled: 'yes' } },
        { merge: true },
      ),
    );
    await assertFails(
      setDoc(
        doc(as('alice'), 'people/alice/prefs/main'),
        { seen: { other: true } },
        { merge: true },
      ),
    );
  });
  it('groups: owner only, name 1–40, at most 50 people', async () => {
    await assertSucceeds(
      setDoc(
        doc(as('alice'), 'people/alice/groups/g1'),
        buildGroup({ name: 'Family', memberPersonIds: ['bob'] }, ts),
      ),
    );
    await assertFails(
      setDoc(
        doc(as('bob'), 'people/alice/groups/g2'),
        buildGroup({ name: 'Family', memberPersonIds: [] }, ts),
      ),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/groups/g3'), {
        name: 'x'.repeat(41),
        memberPersonIds: [],
      }),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/groups/g4'), {
        name: 'Big',
        memberPersonIds: Array.from({ length: 51 }, (_, i) => `p${i}`),
      }),
    );
    await assertSucceeds(deleteDoc(doc(as('alice'), 'people/alice/groups/g1')));
  });
});
