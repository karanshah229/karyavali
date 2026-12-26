/**
 * M2a rules: members and roles, project cards, task-only access by
 * assignment, comments (threads, edit/delete, reactions) and relations.
 * Every role (owner, member, viewer, assignee-only, outsider) is tried on
 * every access path.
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
  deleteDoc,
  deleteField,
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
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  buildMember,
  buildNewComment,
  buildRelation,
  changeMemberRole,
  changeRelationType,
  completeTask,
  defaultColumns,
  deleteComment,
  editComment,
  editTask,
  moveTask,
  removeRelation,
  replaceServerTime,
  setAssignees,
  setChecklistItemDone,
  addChecklistItem,
  toggleReaction,
  unassignMe,
  uncompleteTask,
} from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

// P: alice owner, bob member, vera viewer. carol is assigned to P/T1 without
// being a member (task-only); vera is assigned to T1 too (Viewer + assignee).
// T3 is unassigned. mallory has no access. dan is not on Karyavali yet.
// Q: zed's project with task QT (bob cannot see it).
const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;
const ts = serverTimestamp();
const columns = defaultColumns();
const project = { columns };

function projectDoc(owner: string, memberIds: string[], o: Record<string, unknown> = {}) {
  return {
    name: 'Home',
    description: null,
    key: 'HOME',
    nextNumber: 9,
    ownerId: owner,
    memberIds,
    columns,
    tags: {},
    defaultCompletionMode: 'any',
    archived: false,
    lastModifiedBy: owner,
    ...o,
  };
}

function taskDoc(o: Record<string, unknown> = {}) {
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
    responsibleIds: ['bob'],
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

const T1 = {
  assigneeIds: ['carol', 'vera'],
  responsibleIds: ['carol', 'vera'],
  completion: { mode: 'all', doneBy: {} as Record<string, unknown> },
  checklist: [{ id: 'i1', text: 'Call shop', done: false }],
};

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
    for (const p of ['alice', 'bob', 'vera', 'carol', 'erin', 'zed', 'mallory'])
      await setDoc(doc(db, `peoplePublic/${p}`), {
        state: 'active',
        displayName: p,
        avatarUrl: null,
        phoneMasked: 'x',
      });
    await setDoc(doc(db, 'peoplePublic/dan'), {
      state: 'dormant',
      displayName: null,
      avatarUrl: null,
      phoneMasked: 'x',
    });
    await setDoc(doc(db, 'projects/P'), projectDoc('alice', ['alice', 'bob', 'vera']));
    const m = (role: string, via = 'invite') => ({ role, state: 'active', addedBy: 'alice', via });
    await setDoc(doc(db, 'projects/P/members/alice'), m('owner', 'creator'));
    await setDoc(doc(db, 'projects/P/members/bob'), m('member'));
    await setDoc(doc(db, 'projects/P/members/vera'), m('viewer'));
    await setDoc(doc(db, 'projects/P/audit/e1'), { type: 'member_added', actorId: 'alice' });
    await setDoc(doc(db, 'projectCards/P'), {
      name: 'Home',
      key: 'HOME',
      columns,
      accessIds: ['alice', 'bob', 'vera', 'carol'],
      memberIds: ['alice', 'bob', 'vera'],
      taskAccessIds: ['carol'],
    });
    await setDoc(doc(db, 'projects/P/tasks/T1'), taskDoc(T1));
    await setDoc(doc(db, 'projects/P/tasks/T3'), taskDoc({ title: 'Paint' }));
    await setDoc(doc(db, 'projects/P/tasks/T4'), taskDoc({ title: 'Clean' }));
    await setDoc(doc(db, 'projects/P/tasks/TD'), taskDoc({ ...T1, deletedAt: new Date() }));
    await setDoc(doc(db, 'projects/P/tasks/T1/comments/c1'), {
      ...buildNewComment({ authorId: 'carol', body: 'top' }, new Date()),
    });
    await setDoc(doc(db, 'projects/P/tasks/T1/comments/r1'), {
      ...buildNewComment(
        { authorId: 'alice', body: 'reply', replyTo: { id: 'c1', parentCommentId: null } },
        new Date(),
      ),
    });
    await setDoc(doc(db, 'projects/P/tasks/T3/comments/c3'), {
      ...buildNewComment({ authorId: 'bob', body: 'on T3' }, new Date()),
    });
    await setDoc(doc(db, 'projects/P/tasks/T1/links/P__T3'), {
      ...buildRelation(
        {
          projectId: 'P',
          taskId: 'T1',
          type: 'relates_to',
          otherProjectId: 'P',
          otherTaskId: 'T3',
          actorId: 'bob',
        },
        new Date(),
      ).relation,
    });
    await setDoc(doc(db, 'projects/Q'), projectDoc('zed', ['zed'], { key: 'Q' }));
    await setDoc(doc(db, 'projects/Q/members/zed'), m('owner', 'creator'));
    await setDoc(
      doc(db, 'projects/Q/tasks/QT'),
      taskDoc({ creatorId: 'zed', responsibleIds: ['zed'] }),
    );
    await setDoc(
      doc(db, 'projects/personal_alice'),
      projectDoc('alice', ['alice'], { key: 'ME', personal: true }),
    );
    await setDoc(doc(db, 'projects/personal_alice/members/alice'), m('owner', 'creator'));
  });
});

const member = (personId: string, personState: 'active' | 'dormant', o = {}) =>
  replaceServerTime(
    buildMember({
      personId,
      personState,
      role: 'member',
      addedBy: 'alice',
      via: 'invite',
      ...o,
    }),
    ts,
  );

describe('M2 members', () => {
  it('owner invites; state must match the person (pending when not on Karyavali yet)', async () => {
    await assertSucceeds(
      setDoc(doc(as('alice'), 'projects/P/members/erin'), member('erin', 'active')),
    );
    await assertSucceeds(
      setDoc(doc(as('alice'), 'projects/P/members/dan'), member('dan', 'dormant')),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/members/carol'), {
        ...member('carol', 'active'),
        state: 'pending',
      }),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/members/ghost'), member('ghost', 'active')),
    );
    await assertSucceeds(
      setDoc(
        doc(as('alice'), 'projects/P/members/carol'),
        member('carol', 'active', { role: 'viewer' }),
      ),
    );
  });

  it('only the owner adds, also via assignment; members, viewers and outsiders cannot', async () => {
    const viaAssign = (by: string) =>
      replaceServerTime(
        buildMember({
          personId: 'erin',
          personState: 'active',
          role: 'member',
          addedBy: by,
          via: 'assignment',
          viaTaskId: 'T3',
        }),
        ts,
      );
    await assertFails(setDoc(doc(as('bob'), 'projects/P/members/erin'), viaAssign('bob')));
    await assertFails(setDoc(doc(as('vera'), 'projects/P/members/erin'), viaAssign('vera')));
    await assertFails(setDoc(doc(as('carol'), 'projects/P/members/erin'), viaAssign('carol')));
    await assertFails(
      setDoc(doc(as('bob'), 'projects/P/members/erin'), {
        ...member('erin', 'active'),
        addedBy: 'bob',
      }),
    );
    await assertSucceeds(setDoc(doc(as('alice'), 'projects/P/members/erin'), viaAssign('alice')));
  });

  it('owner role, wrong addedBy and the Personal project are refused', async () => {
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/members/erin'), {
        ...member('erin', 'active'),
        role: 'owner',
      }),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/members/erin'), {
        ...member('erin', 'active'),
        addedBy: 'bob',
      }),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'projects/personal_alice/members/erin'), member('erin', 'active')),
    );
  });

  it('owner changes Member <-> Viewer with a stamp; nothing else', async () => {
    const ref = (db: Firestore, id: string) => doc(db, `projects/P/members/${id}`);
    // Unstamped first (later updates leave lastModifiedBy = alice on the doc).
    await assertFails(updateDoc(ref(as('alice'), 'vera'), { role: 'member' }));
    await assertSucceeds(
      updateDoc(
        ref(as('alice'), 'bob'),
        replaceServerTime(changeMemberRole('alice', 'viewer'), ts),
      ),
    );
    await assertSucceeds(
      updateDoc(
        ref(as('alice'), 'vera'),
        replaceServerTime(changeMemberRole('alice', 'member'), ts),
      ),
    );
    await assertFails(
      updateDoc(ref(as('alice'), 'vera'), {
        role: 'owner',
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(
        ref(as('alice'), 'alice'),
        replaceServerTime(changeMemberRole('alice', 'member'), ts),
      ),
    );
    await assertFails(
      updateDoc(ref(as('alice'), 'vera'), {
        state: 'pending',
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(ref(as('bob'), 'vera'), replaceServerTime(changeMemberRole('bob', 'member'), ts)),
    );
  });

  it('leave and remove are callables only: no client deletes', async () => {
    await assertFails(deleteDoc(doc(as('vera'), 'projects/P/members/vera')));
    await assertFails(deleteDoc(doc(as('alice'), 'projects/P/members/bob')));
    await assertFails(deleteDoc(doc(as('alice'), 'projects/P/members/alice')));
  });

  it('project History: members read, nobody writes', async () => {
    await assertSucceeds(
      getDocs(query(collection(as('vera'), 'projects/P/audit'), orderBy('at', 'desc'))),
    );
    await assertFails(getDoc(doc(as('carol'), 'projects/P/audit/e1')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/audit/e1')));
    await assertFails(setDoc(doc(as('alice'), 'projects/P/audit/x'), { type: 'member_added' }));
  });
});

describe('M2 project cards', () => {
  it('readable by members and task-only people; never writable', async () => {
    await assertSucceeds(getDoc(doc(as('carol'), 'projectCards/P')));
    await assertSucceeds(getDoc(doc(as('vera'), 'projectCards/P')));
    await assertFails(getDoc(doc(as('mallory'), 'projectCards/P')));
    await assertSucceeds(getDoc(doc(as('mallory'), 'projectCards/notYet')));
    await assertSucceeds(
      getDocs(
        query(
          collection(as('carol'), 'projectCards'),
          where('accessIds', 'array-contains', 'carol'),
        ),
      ),
    );
    await assertFails(getDocs(collection(as('carol'), 'projectCards')));
    await assertFails(setDoc(doc(as('alice'), 'projectCards/P'), { name: 'x' }));
    // The project itself stays closed to task-only people.
    await assertFails(getDoc(doc(as('carol'), 'projects/P')));
  });
});

describe('M2 task-only access (rights follow the assignment)', () => {
  const t1 = (db: Firestore) => doc(db, 'projects/P/tasks/T1');
  const task1 = taskDoc(T1) as unknown as Parameters<typeof moveTask>[0]['task'] & {
    checklist: { id: string; text: string; done: boolean }[];
    creatorId: string;
    assigneeIds: string[];
  };

  for (const who of ['carol', 'vera']) {
    it(`${who} (assignee) moves status, marks own part, ticks checklist`, async () => {
      await assertSucceeds(getDoc(t1(as(who))));
      await assertSucceeds(
        updateDoc(
          t1(as(who)),
          replaceServerTime(
            moveTask({ project, task: task1, columnId: 'doing', order: 'b0', actorId: who }),
            ts,
          ),
        ),
      );
      await assertSucceeds(
        updateDoc(
          t1(as(who)),
          replaceServerTime(completeTask({ project, task: task1, actorId: who, order: 'z' }), ts),
        ),
      );
      await assertSucceeds(
        updateDoc(t1(as(who)), replaceServerTime(setChecklistItemDone(task1, 'i1', true, who), ts)),
      );
    });

    it(`${who} (assignee) cannot edit, reassign, add checklist items or complete for others`, async () => {
      await assertFails(
        updateDoc(t1(as(who)), replaceServerTime(editTask(who, { title: 'X' }), ts)),
      );
      await assertFails(
        updateDoc(
          t1(as(who)),
          replaceServerTime(setAssignees(task1, ['carol', 'vera', 'erin'], who), ts),
        ),
      );
      await assertFails(
        updateDoc(
          t1(as(who)),
          replaceServerTime(addChecklistItem(task1, { id: 'i2', text: 'x' }, who), ts),
        ),
      );
      const other = who === 'carol' ? 'vera' : 'carol';
      await assertFails(
        updateDoc(t1(as(who)), {
          [`completion.doneBy.${other}`]: ts,
          lastModifiedBy: who,
          updatedAt: ts,
        }),
      );
      await assertFails(
        updateDoc(t1(as(who)), { deletedAt: ts, lastModifiedBy: who, updatedAt: ts }),
      );
    });

    it(`${who} can "Unassign me", never someone else`, async () => {
      await assertSucceeds(updateDoc(t1(as(who)), replaceServerTime(unassignMe(task1, who), ts)));
    });
  }

  it('unassigning someone else, or a wrong responsibleIds, is refused', async () => {
    await assertFails(
      updateDoc(t1(as('carol')), {
        assigneeIds: ['carol'],
        responsibleIds: ['carol'],
        lastModifiedBy: 'carol',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(t1(as('carol')), {
        assigneeIds: ['vera'],
        responsibleIds: ['vera', 'carol'],
        lastModifiedBy: 'carol',
        updatedAt: ts,
      }),
    );
    // The last assignee leaving: responsibleIds falls back to the creator.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'projects/P/tasks/T1'), {
        assigneeIds: ['carol'],
        responsibleIds: ['carol'],
      });
    });
    await assertSucceeds(
      updateDoc(
        t1(as('carol')),
        replaceServerTime(unassignMe({ creatorId: 'bob', assigneeIds: ['carol'] }, 'carol'), ts),
      ),
    );
  });

  it('own part undone in Everyone completes keeps the others', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'projects/P/tasks/T1'), {
        'completion.doneBy': { carol: new Date(1000), vera: new Date(2000) },
      });
    });
    const snap = await getDoc(t1(as('carol')));
    const live = snap.data() as typeof task1;
    await assertSucceeds(
      updateDoc(
        t1(as('carol')),
        replaceServerTime(
          uncompleteTask({
            project,
            task: live,
            actorId: 'carol',
            order: 'a',
            onlyOwnCompletion: true,
          }),
          ts,
        ),
      ),
    );
  });

  it('not assigned: viewer reads but cannot write; non-member cannot read', async () => {
    await assertSucceeds(getDoc(doc(as('vera'), 'projects/P/tasks/T3')));
    await assertFails(
      updateDoc(
        doc(as('vera'), 'projects/P/tasks/T3'),
        replaceServerTime(
          moveTask({
            project,
            task: taskDoc() as never,
            columnId: 'doing',
            order: 'b',
            actorId: 'vera',
          }),
          ts,
        ),
      ),
    );
    await assertFails(getDoc(doc(as('carol'), 'projects/P/tasks/T3')));
    await assertFails(getDoc(doc(as('mallory'), 'projects/P/tasks/T1')));
  });

  it('assignee queries: across projects and subtasks assigned to me', async () => {
    await assertSucceeds(
      getDocs(
        query(
          collectionGroup(as('carol'), 'tasks'),
          where('assigneeIds', 'array-contains', 'carol'),
          where('archived', '==', false),
          where('deletedAt', '==', null),
          orderBy('updatedAt', 'desc'),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(as('carol'), 'projects/P/tasks'),
          where('parentId', '==', 'T1'),
          where('assigneeIds', 'array-contains', 'carol'),
          where('deletedAt', '==', null),
          orderBy('order', 'asc'),
        ),
      ),
    );
    await assertFails(
      getDocs(query(collection(as('carol'), 'projects/P/tasks'), where('parentId', '==', 'T1'))),
    );
  });

  it('server-only counters stay locked for editors too', async () => {
    for (const f of ['subtaskCount', 'openBlockerCount', 'blockedByIds', 'openBlockerIds']) {
      await assertFails(
        updateDoc(doc(as('bob'), 'projects/P/tasks/T3'), {
          [f]: 1,
          lastModifiedBy: 'bob',
          updatedAt: ts,
        }),
      );
    }
  });
});

describe('M2 comments', () => {
  const cref = (db: Firestore, task: string, id: string) =>
    doc(db, `projects/P/tasks/${task}/comments/${id}`);
  const newComment = (by: string, o: Record<string, unknown> = {}) =>
    replaceServerTime(buildNewComment({ authorId: by, body: 'hi @{bob}', ...o }), ts);

  it('owner, member and assignees (incl. an assigned Viewer) comment; others do not', async () => {
    await assertSucceeds(setDoc(cref(as('alice'), 'T1', 'n1'), newComment('alice')));
    await assertSucceeds(setDoc(cref(as('bob'), 'T3', 'n2'), newComment('bob')));
    await assertSucceeds(setDoc(cref(as('carol'), 'T1', 'n3'), newComment('carol')));
    await assertSucceeds(setDoc(cref(as('vera'), 'T1', 'n4'), newComment('vera')));
    await assertFails(setDoc(cref(as('vera'), 'T3', 'n5'), newComment('vera')));
    await assertFails(setDoc(cref(as('carol'), 'T3', 'n6'), newComment('carol')));
    await assertFails(setDoc(cref(as('mallory'), 'T1', 'n7'), newComment('mallory')));
    await assertFails(setDoc(cref(as('bob'), 'T1', 'n8'), newComment('alice')));
    await assertFails(setDoc(cref(as('bob'), 'TD', 'n9'), newComment('bob')));
  });

  it('reads follow the task; queries for the task work', async () => {
    await assertSucceeds(
      getDocs(query(collection(as('carol'), 'projects/P/tasks/T1/comments'), orderBy('createdAt'))),
    );
    await assertSucceeds(getDoc(cref(as('vera'), 'T3', 'c3')));
    await assertFails(getDoc(cref(as('carol'), 'T3', 'c3')));
  });

  it('threads are one level deep', async () => {
    await assertSucceeds(
      setDoc(
        cref(as('bob'), 'T1', 'n1'),
        newComment('bob', { replyTo: { id: 'c1', parentCommentId: null } }),
      ),
    );
    await assertFails(
      setDoc(cref(as('bob'), 'T1', 'n2'), { ...newComment('bob'), parentCommentId: 'r1' }),
    );
    await assertFails(
      setDoc(cref(as('bob'), 'T1', 'n3'), { ...newComment('bob'), parentCommentId: 'missing' }),
    );
  });

  it('create shape: no reactions, no edit/delete stamps, server time, known keys', async () => {
    await assertFails(
      setDoc(cref(as('bob'), 'T1', 'n1'), { ...newComment('bob'), reactions: { bob: ['heart'] } }),
    );
    await assertFails(setDoc(cref(as('bob'), 'T1', 'n2'), { ...newComment('bob'), editedAt: ts }));
    await assertFails(
      setDoc(cref(as('bob'), 'T1', 'n3'), { ...newComment('bob'), createdAt: new Date(0) }),
    );
    await assertFails(setDoc(cref(as('bob'), 'T1', 'n4'), { ...newComment('bob'), body: '' }));
    await assertFails(setDoc(cref(as('bob'), 'T1', 'n5'), { ...newComment('bob'), pinned: true }));
  });

  it('author edits (editedAt) and deletes (body cleared); nobody else; nothing after delete', async () => {
    const c1 = { authorId: 'carol', deletedAt: null };
    await assertSucceeds(
      updateDoc(
        cref(as('carol'), 'T1', 'c1'),
        replaceServerTime(editComment(c1, 'edited', 'carol'), ts),
      ),
    );
    await assertFails(
      updateDoc(cref(as('carol'), 'T1', 'c1'), {
        body: 'sneaky',
        lastModifiedBy: 'carol',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(
        cref(as('alice'), 'T1', 'c1'),
        replaceServerTime(editComment({ authorId: 'alice', deletedAt: null }, 'mod', 'alice'), ts),
      ),
    );
    await assertFails(
      updateDoc(cref(as('carol'), 'T1', 'c1'), {
        deletedAt: ts,
        lastModifiedBy: 'carol',
        updatedAt: ts,
      }),
    );
    await assertSucceeds(
      updateDoc(cref(as('carol'), 'T1', 'c1'), replaceServerTime(deleteComment(c1, 'carol'), ts)),
    );
    await assertFails(
      updateDoc(
        cref(as('carol'), 'T1', 'c1'),
        replaceServerTime(editComment(c1, 'back again', 'carol'), ts),
      ),
    );
    await assertFails(deleteDoc(cref(as('carol'), 'T1', 'c1')));
  });

  it('reactions: own entry, fixed set, by people who may comment', async () => {
    const live = { reactions: {}, deletedAt: null };
    await assertSucceeds(
      updateDoc(
        cref(as('bob'), 'T1', 'c1'),
        replaceServerTime(toggleReaction(live, 'thumbs_up', 'bob'), ts),
      ),
    );
    await assertSucceeds(
      updateDoc(
        cref(as('vera'), 'T1', 'c1'),
        replaceServerTime(toggleReaction(live, 'heart', 'vera'), ts),
      ),
    );
    await assertFails(
      updateDoc(cref(as('bob'), 'T1', 'c1'), {
        'reactions.alice': ['heart'],
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(cref(as('bob'), 'T1', 'c1'), {
        'reactions.bob': ['poop'],
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
    await assertFails(
      updateDoc(
        cref(as('vera'), 'T3', 'c3'),
        replaceServerTime(toggleReaction(live, 'heart', 'vera'), ts),
      ),
    );
    await assertFails(
      updateDoc(
        cref(as('mallory'), 'T1', 'c1'),
        replaceServerTime(toggleReaction(live, 'heart', 'mallory'), ts),
      ),
    );
    await assertFails(
      updateDoc(cref(as('bob'), 'T1', 'c1'), {
        'reactions.bob': ['heart'],
        body: 'x',
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
    // Removing my entry entirely is fine too.
    await assertSucceeds(
      updateDoc(cref(as('bob'), 'T1', 'c1'), {
        'reactions.bob': deleteField(),
        lastModifiedBy: 'bob',
        updatedAt: ts,
      }),
    );
  });
});

describe('M2 relations', () => {
  const rel = (by: string, o: Partial<Parameters<typeof buildRelation>[0]> = {}) => {
    const { id, relation } = buildRelation({
      projectId: 'P',
      taskId: 'T3',
      type: 'blocked_by',
      otherProjectId: 'P',
      otherTaskId: 'T1',
      actorId: by,
      ...o,
    });
    return { id, relation: replaceServerTime(relation, ts) };
  };
  const lref = (db: Firestore, task: string, id: string) =>
    doc(db, `projects/P/tasks/${task}/links/${id}`);

  it('owner and member add; viewers, assignees and outsiders do not', async () => {
    const r = rel('bob');
    await assertSucceeds(setDoc(lref(as('bob'), 'T3', r.id), r.relation));
    const a = rel('alice', { type: 'relates_to', otherTaskId: 'T4' });
    await assertSucceeds(setDoc(lref(as('alice'), 'T3', a.id), a.relation));
    await assertFails(setDoc(lref(as('vera'), 'T3', 'P__T1'), rel('vera').relation));
    await assertFails(
      setDoc(
        lref(as('carol'), 'T1', 'P__T3'),
        rel('carol', { taskId: 'T1', otherTaskId: 'T3' }).relation,
      ),
    );
    await assertFails(setDoc(lref(as('mallory'), 'T3', 'P__T1'), rel('mallory').relation));
  });

  it('the id names the other task; no self relation; the other task must be readable', async () => {
    await assertFails(setDoc(lref(as('bob'), 'T3', 'wrong'), rel('bob').relation));
    await assertFails(
      setDoc(lref(as('bob'), 'T3', 'P__T3'), { ...rel('bob').relation, otherTaskId: 'T3' }),
    );
    const q = rel('bob', { otherProjectId: 'Q', otherTaskId: 'QT' });
    await assertFails(setDoc(lref(as('bob'), 'T3', q.id), q.relation));
    const missing = rel('bob', { otherTaskId: 'nope' });
    await assertFails(setDoc(lref(as('bob'), 'T3', missing.id), missing.relation));
    await assertFails(
      setDoc(lref(as('bob'), 'T3', 'P__T1'), { ...rel('bob').relation, type: 'duplicates' }),
    );
    await assertFails(
      setDoc(lref(as('bob'), 'T3', 'P__T1'), { ...rel('bob').relation, createdBy: 'alice' }),
    );
  });

  it('retype and soft delete; never hard delete', async () => {
    const ref = lref(as('bob'), 'T1', 'P__T3');
    await assertSucceeds(
      updateDoc(ref, replaceServerTime(changeRelationType('blocks', 'bob'), ts)),
    );
    await assertSucceeds(updateDoc(ref, replaceServerTime(removeRelation('bob'), ts)));
    await assertFails(
      updateDoc(ref, { deletedAt: new Date(0), lastModifiedBy: 'bob', updatedAt: ts }),
    );
    await assertFails(updateDoc(ref, { otherTaskId: 'TD', lastModifiedBy: 'bob', updatedAt: ts }));
    await assertFails(deleteDoc(ref));
    await assertFails(
      updateDoc(lref(as('vera'), 'T1', 'P__T3'), replaceServerTime(removeRelation('vera'), ts)),
    );
  });

  it("otherSideHidden is the server's: nobody writes it, on a deleted task or a live one (KD-85)", async () => {
    const asServer = (f: (db: Firestore) => Promise<void>) =>
      env.withSecurityRulesDisabled((ctx) => f(ctx.firestore() as unknown as Firestore));
    const change = (by: string) => replaceServerTime(changeRelationType('blocks', by), ts);
    const remove = (by: string) => replaceServerTime(removeRelation(by), ts);
    const stamp = (by: string) => ({ lastModifiedBy: by, updatedAt: ts });
    const at = (by: string) => lref(as(by), 'T1', 'P__T3');

    // A live task: not added, alone or with an allowed change, nor on a new relation.
    for (const by of ['alice', 'bob']) {
      await assertFails(updateDoc(at(by), { otherSideHidden: true, ...stamp(by) }));
      await assertFails(updateDoc(at(by), { ...change(by), otherSideHidden: true }));
      const r = rel(by, { otherTaskId: 'T4' });
      await assertFails(setDoc(lref(as(by), 'T3', r.id), { ...r.relation, otherSideHidden: true }));
      await assertFails(
        setDoc(lref(as(by), 'T3', r.id), { ...r.relation, otherSideHidden: false }),
      );
    }

    // On the doc, the task deleted: no change at all, and it can't be taken off.
    const refused = async () => {
      for (const by of ['alice', 'bob']) {
        await assertFails(updateDoc(at(by), change(by)));
        await assertFails(updateDoc(at(by), remove(by)));
        await assertFails(updateDoc(at(by), { otherSideHidden: false, ...stamp(by) }));
        await assertFails(updateDoc(at(by), { otherSideHidden: deleteField(), ...stamp(by) }));
        await assertFails(updateDoc(at(by), { ...remove(by), otherSideHidden: deleteField() }));
      }
    };
    await asServer(async (db) => {
      await updateDoc(lref(db, 'T1', 'P__T3'), { otherSideHidden: true });
      await updateDoc(doc(db, 'projects/P/tasks/T1'), { deletedAt: new Date() });
    });
    await refused();
    // Restored, for the moment until the server has taken it off: the same.
    await asServer((db) => updateDoc(doc(db, 'projects/P/tasks/T1'), { deletedAt: null }));
    await refused();
    await asServer((db) => updateDoc(lref(db, 'T1', 'P__T3'), { otherSideHidden: deleteField() }));
    await assertSucceeds(updateDoc(at('bob'), remove('bob')));
  });

  it('readable like the task (assignees included)', async () => {
    await assertSucceeds(getDocs(collection(as('carol'), 'projects/P/tasks/T1/links')));
    await assertSucceeds(getDoc(lref(as('vera'), 'T1', 'P__T3')));
    await assertFails(getDoc(lref(as('mallory'), 'T1', 'P__T3')));
  });

  it('a batch adding a relation and nothing else of the task works offline-style', async () => {
    const db = as('bob');
    const b = writeBatch(db);
    const r = rel('bob', { type: 'blocks' });
    b.set(lref(db, 'T3', r.id), r.relation);
    await assertSucceeds(b.commit());
  });
});

describe('M2 tags and deleted comment text', () => {
  it('members add new tags only; renaming and deleting stay owner-only; viewers cannot', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'projects/P'), {
        tags: { t1: { name: 'Home', color: 'red' } },
      });
    });
    const p = (db: Firestore) => doc(db, 'projects/P');
    const stamp = (by: string) => ({ lastModifiedBy: by, updatedAt: ts });
    await assertSucceeds(
      updateDoc(p(as('bob')), { 'tags.t2': { name: 'Car', color: 'blue' }, ...stamp('bob') }),
    );
    await assertFails(
      updateDoc(p(as('bob')), { 'tags.t1': { name: 'Renamed', color: 'red' }, ...stamp('bob') }),
    );
    await assertFails(updateDoc(p(as('bob')), { tags: {}, ...stamp('bob') }));
    await assertFails(
      updateDoc(p(as('bob')), {
        'tags.t3': { name: 'X', color: 'red' },
        name: 'Mine',
        ...stamp('bob'),
      }),
    );
    await assertFails(
      updateDoc(p(as('vera')), { 'tags.t4': { name: 'V', color: 'red' }, ...stamp('vera') }),
    );
    await assertFails(
      updateDoc(p(as('carol')), { 'tags.t5': { name: 'C', color: 'red' }, ...stamp('carol') }),
    );
    await assertSucceeds(
      updateDoc(p(as('alice')), {
        'tags.t1': { name: 'Renamed', color: 'red' },
        ...stamp('alice'),
      }),
    );
  });

  it('deleted comment text is readable by its author only, never client-written', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'people/carol/deletedComments/P__T1__c1'), {
        body: 'secret',
      });
    });
    await assertSucceeds(getDoc(doc(as('carol'), 'people/carol/deletedComments/P__T1__c1')));
    await assertFails(getDoc(doc(as('alice'), 'people/carol/deletedComments/P__T1__c1')));
    await assertFails(setDoc(doc(as('carol'), 'people/carol/deletedComments/x'), { body: 'x' }));
  });
});
