/**
 * KD-39 Nudge: people/{pid}/nudges/{taskId} is written only by the nudgeTask callable (Admin
 * SDK), so the once-a-day limit can't be reset from a phone. Its owner may read it. Each person
 * who may nudge keeps their own state, so two of them can each nudge it the same day.
 *
 * Who may nudge (shared `canNudge`) is whoever these rules let change the task's Status: Owners and
 * Members (`editorUpdate`), and assignees whatever their role, members or not (`assigneeUpdate`).
 * The last test pins the two together for each kind of person.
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
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  canNudge,
  defaultColumns,
  moveTask,
  replaceServerTime,
  type Role,
} from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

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
    await setDoc(doc(c.firestore(), 'people/alice/nudges/T1'), {
      projectId: 'P',
      taskId: 'T1',
      at: null,
      dayKey: '2026-12-24',
      timeZone: 'Asia/Kolkata',
      recipientIds: ['bob'],
    });
    // Bob (a Member, not the creator) nudged the same task the same day.
    await setDoc(doc(c.firestore(), 'people/bob/nudges/T1'), {
      projectId: 'P',
      taskId: 'T1',
      at: null,
      dayKey: '2026-12-24',
      timeZone: 'Asia/Kolkata',
      recipientIds: ['alice', 'carol'],
    });
    // KD-49: Alice's "Nudge everyone" of project P today.
    await setDoc(doc(c.firestore(), 'people/alice/projectNudges/P'), {
      projectId: 'P',
      at: null,
      dayKey: '2026-12-24',
      timeZone: 'Asia/Kolkata',
      recipientIds: ['bob'],
      taskCount: 3,
    });
  });
});

describe('KD-39 nudges', () => {
  it('each person who nudges reads their own nudge state; nobody else does', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/nudges/T1')));
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/nudges/T2')));
    await assertSucceeds(getDoc(doc(as('bob'), 'people/bob/nudges/T1')));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/nudges/T1')));
    await assertFails(getDoc(doc(as('alice'), 'people/bob/nudges/T1')));
  });

  it('no client writes it, the owner included (the limit is the server’s)', async () => {
    const mine = doc(as('alice'), 'people/alice/nudges/T1');
    await assertFails(updateDoc(mine, { dayKey: '2026-12-01' }));
    await assertFails(deleteDoc(mine));
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/nudges/T2'), { projectId: 'P', taskId: 'T2' }),
    );
    await assertFails(
      setDoc(doc(as('bob'), 'people/alice/nudges/T3'), { projectId: 'P', taskId: 'T3' }),
    );
    await assertFails(updateDoc(doc(as('bob'), 'people/bob/nudges/T1'), { dayKey: '2026-12-01' }));
    await assertFails(deleteDoc(doc(as('bob'), 'people/bob/nudges/T1')));
  });
  it('canNudge matches who the rules let move the Status, members of the project or not', async () => {
    const columns = defaultColumns();
    const task = {
      kind: 'task',
      title: 'Fix the gate',
      description: '',
      columnId: 'todo',
      statusCategory: 'open',
      order: 'a0',
      priority: null,
      tagIds: [],
      assigneeIds: ['carol', 'vera'],
      responsibleIds: ['carol', 'vera'],
      completion: { mode: 'all', doneBy: {} },
      creatorId: 'alice',
      archived: false,
      deletedAt: null,
      parentId: null,
      ancestorIds: [],
      checklist: [],
      lastModifiedBy: 'alice',
    };
    // alice Owner, bob Member (not assigned), vera assigned Viewer, erin unassigned Viewer,
    // carol assigned and not a member (task-only, no members doc), zed a stranger.
    const roles: Record<string, Role | null> = {
      alice: 'owner',
      bob: 'member',
      vera: 'viewer',
      erin: 'viewer',
      carol: null,
      zed: null,
    };
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'projects/P'), {
        name: 'Home',
        description: null,
        key: 'HOME',
        nextNumber: 9,
        ownerId: 'alice',
        memberIds: ['alice', 'bob', 'vera', 'erin'],
        columns,
        tags: {},
        defaultCompletionMode: 'any',
        archived: false,
        lastModifiedBy: 'alice',
      });
      for (const [pid, role] of Object.entries(roles))
        if (role)
          await setDoc(doc(db, `projects/P/members/${pid}`), {
            role,
            state: 'active',
            addedBy: 'alice',
            via: 'invite',
          });
      await setDoc(doc(db, 'projects/P/tasks/T1'), task);
    });
    for (const [pid, role] of Object.entries(roles)) {
      const may = canNudge(task, pid, role);
      expect(may, pid).toBe(['alice', 'bob', 'vera', 'carol'].includes(pid));
      const move = updateDoc(
        doc(as(pid), 'projects/P/tasks/T1'),
        replaceServerTime(
          moveTask({
            project: { columns },
            task: task as unknown as Parameters<typeof moveTask>[0]['task'],
            columnId: 'doing',
            order: 'b0',
            actorId: pid,
          }),
          serverTimestamp(),
        ),
      );
      await (may ? assertSucceeds(move) : assertFails(move));
    }
  });
});

describe('KD-49 project nudges', () => {
  it('only its owner reads the "Nudge everyone" state', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/projectNudges/P')));
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/projectNudges/Q')));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/projectNudges/P')));
  });

  it('no client writes it, the owner included (the once-a-day limit is the server’s)', async () => {
    const mine = doc(as('alice'), 'people/alice/projectNudges/P');
    await assertFails(updateDoc(mine, { dayKey: '2026-12-01' }));
    await assertFails(deleteDoc(mine));
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/projectNudges/Q'), {
        projectId: 'Q',
        at: serverTimestamp(),
        dayKey: '2026-12-24',
        timeZone: 'Asia/Kolkata',
        recipientIds: [],
        taskCount: 0,
      }),
    );
    await assertFails(setDoc(doc(as('bob'), 'people/alice/projectNudges/Q'), { projectId: 'Q' }));
  });
});
