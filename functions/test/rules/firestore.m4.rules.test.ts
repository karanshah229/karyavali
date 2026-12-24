/**
 * M4 rules: custom field definitions (Owner only) and values (editors only;
 * Viewers and task-only assignees read), rules (Owner writes, Owners and
 * Members read, server-only bookkeeping, needs_person the only client
 * pause), recent runs (Owner reads), templates (owner only), import jobs
 * (create queued, re-queue a stopped one), export records (read only),
 * template starter tasks, and the import / export Storage paths.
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
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  addFieldDef,
  BUILT_IN_TEMPLATES,
  buildRule,
  buildTemplateFromProject,
  defaultColumns,
  deleteFieldDef,
  planProjectFromTemplate,
  replaceServerTime,
  setTaskField,
  type FieldDef,
} from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;
const storageAs = (pid: string) => env.authenticatedContext(`uid-${pid}`, { pid }).storage();
const ts = serverTimestamp();
const columns = defaultColumns();
const fieldDefs: Record<string, FieldDef<unknown>> = {
  cost: {
    name: 'Cost',
    type: 'number',
    options: [],
    order: 'a0',
    createdAt: null,
    deletedAt: null,
  },
};

// P: alice owner, bob member, vera viewer; carol is assigned to T1 only.
function taskDoc(o: Record<string, unknown> = {}) {
  return {
    kind: 'task',
    title: 'Buy router',
    columnId: 'todo',
    statusCategory: 'open',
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

const ctx = { columns, tags: {}, fieldDefs, memberIds: ['alice', 'bob', 'vera'] };
const ruleDoc = (actor: string) =>
  replaceServerTime(
    buildRule(
      {
        trigger: { type: 'moved_to', columnId: 'doing' },
        actions: [{ kind: 'assign', value: 'actor' }],
        order: 'a0',
        sentence: 'When a task moves to Doing, assign the person who made the change.',
      },
      ctx,
      actor,
    ),
    ts,
  );

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-karyavali',
    firestore: {
      ...hostPort('FIRESTORE_EMULATOR_HOST', '127.0.0.1:28080'),
      rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'),
    },
    storage: {
      ...hostPort('FIREBASE_STORAGE_EMULATOR_HOST', '127.0.0.1:29199'),
      rules: readFileSync(resolve(__dirname, '../../../storage.rules'), 'utf8'),
    },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'projects/P'), {
      name: 'Proj',
      key: 'PRJ',
      nextNumber: 3,
      ownerId: 'alice',
      memberIds: ['alice', 'bob', 'vera'],
      columns,
      tags: {},
      fieldDefs,
      activeRuleCount: 1,
      rulesVersion: 2,
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: 'alice',
    });
    for (const [p, role] of [
      ['alice', 'owner'],
      ['bob', 'member'],
      ['vera', 'viewer'],
    ] as const)
      await setDoc(doc(db, `projects/P/members/${p}`), {
        role,
        state: 'active',
        addedBy: 'x',
        via: 'invite',
      });
    await setDoc(doc(db, 'projects/P/tasks/T1'), taskDoc());
    await setDoc(doc(db, 'projects/P/rules/R1'), ruleDoc('alice'));
    await setDoc(doc(db, 'projects/P/rules/R1/runs/run1'), {
      at: ts,
      taskId: 'T1',
      outcome: 'done',
    });
    await setDoc(doc(db, 'people/alice/exports/E1'), { path: 'exports/alice/E1.csv' });
    await setDoc(doc(db, 'people/alice/imports/STOP'), {
      state: 'stopped',
      fileName: 'a.csv',
      projectId: 'P',
      projectName: 'Proj',
      total: 3,
      written: 1,
      skipped: 0,
      problems: [],
    });
  });
});

describe('custom fields', () => {
  it('only the Owner edits definitions', async () => {
    const patch = (pid: string) =>
      replaceServerTime(
        addFieldDef({ fieldDefs }, { fieldId: 'room', name: 'Room', type: 'text' }, pid),
        ts,
      );
    await assertSucceeds(updateDoc(doc(as('alice'), 'projects/P'), patch('alice')));
    await assertFails(updateDoc(doc(as('bob'), 'projects/P'), patch('bob')));
    await assertSucceeds(
      updateDoc(
        doc(as('alice'), 'projects/P'),
        replaceServerTime(deleteFieldDef({ fieldDefs }, 'cost', 'alice'), ts),
      ),
    );
  });
  it('clients never write the rule counters', async () => {
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P'), {
        activeRuleCount: 5,
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
  });
  it('Owners and Members set values; Viewers and task-only assignees do not', async () => {
    const patch = (pid: string, v = 12) =>
      replaceServerTime(setTaskField({ fieldDefs }, 'cost', v, pid, deleteField()), ts);
    await assertSucceeds(updateDoc(doc(as('bob'), 'projects/P/tasks/T1'), patch('bob')));
    await assertFails(updateDoc(doc(as('vera'), 'projects/P/tasks/T1'), patch('vera', 13)));
    await assertFails(updateDoc(doc(as('carol'), 'projects/P/tasks/T1'), patch('carol', 14)));
    await assertSucceeds(getDoc(doc(as('carol'), 'projects/P/tasks/T1')));
  });
  it('caps values at 10', async () => {
    const fields = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`f${i}`, i]));
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P/tasks/T1'), {
        fields,
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
  });
});

describe('rules', () => {
  it('Owner writes; Members read; Viewers and outsiders do not', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'projects/P/rules/R2'), ruleDoc('alice')));
    await assertFails(setDoc(doc(as('bob'), 'projects/P/rules/R3'), ruleDoc('bob')));
    await assertSucceeds(getDoc(doc(as('bob'), 'projects/P/rules/R1')));
    await assertFails(getDoc(doc(as('vera'), 'projects/P/rules/R1')));
    await assertFails(getDoc(doc(as('carol'), 'projects/P/rules/R1')));
    await assertSucceeds(deleteDoc(doc(as('alice'), 'projects/P/rules/R1')));
  });
  it('runs are Owner-only and server-written', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'projects/P/rules/R1/runs/run1')));
    await assertFails(getDoc(doc(as('bob'), 'projects/P/rules/R1/runs/run1')));
    await assertFails(setDoc(doc(as('alice'), 'projects/P/rules/R1/runs/x'), { at: ts }));
  });
  it('clients may pause only for needs_person and never touch the old run counter', async () => {
    const base = ruleDoc('alice');
    await assertSucceeds(
      setDoc(doc(as('alice'), 'projects/P/rules/R4'), {
        ...base,
        state: 'paused',
        pausedReason: { code: 'needs_person', label: null },
      }),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/rules/R5'), {
        ...base,
        state: 'paused',
        pausedReason: { code: 'too_often', label: null },
      }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'projects/P/rules/R1'), {
        runWindow: { startMs: 0, count: 0 },
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
    await assertSucceeds(
      updateDoc(doc(as('alice'), 'projects/P/rules/R1'), {
        enabled: false,
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
    await assertFails(setDoc(doc(as('alice'), 'projects/P/rules/R6'), { ...base, actions: [] }));
  });
  it('a rule that still has the run counter from before KD-56 can be edited', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'projects/P/rules/OLD'), {
        ...ruleDoc('alice'),
        state: 'paused',
        pausedReason: { code: 'too_often', label: null },
        runWindow: { startMs: 0, count: 100 },
        lastRunAt: ts,
      });
    });
    await assertSucceeds(
      updateDoc(doc(as('alice'), 'projects/P/rules/OLD'), {
        name: 'Renamed',
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
    await assertSucceeds(
      updateDoc(doc(as('alice'), 'projects/P/rules/OLD'), {
        enabled: true,
        state: 'active',
        pausedReason: null,
        lastModifiedBy: 'alice',
        updatedAt: ts,
      }),
    );
  });
});

describe('templates, import jobs, exports', () => {
  it('templates are private to their owner', async () => {
    const tpl = replaceServerTime(
      buildTemplateFromProject({
        name: 'Mine',
        project: { columns, tags: {}, defaultCompletionMode: 'any', color: null, avatar: null },
        rules: [],
        includeOpenTasks: false,
      }),
      ts,
    );
    await assertSucceeds(setDoc(doc(as('alice'), 'people/alice/templates/t1'), tpl));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/templates/t2'), tpl));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/templates/t1')));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/templates/t3'), { ...tpl, name: '' }));
  });
  it('import jobs: create queued, re-queue a stopped one, nothing else', async () => {
    const job = {
      state: 'queued',
      fileName: 'jira.csv',
      projectId: 'NEW1',
      projectName: 'ABC',
      total: 3,
      written: 0,
      skipped: 1,
      problems: [],
      createdAt: ts,
      updatedAt: ts,
    };
    await assertSucceeds(setDoc(doc(as('alice'), 'people/alice/imports/J1'), job));
    await assertFails(
      setDoc(doc(as('alice'), 'people/alice/imports/J2'), { ...job, state: 'running' }),
    );
    await assertFails(setDoc(doc(as('alice'), 'people/alice/imports/J3'), { ...job, total: 2001 }));
    await assertFails(setDoc(doc(as('bob'), 'people/alice/imports/J4'), job));
    await assertSucceeds(
      updateDoc(doc(as('alice'), 'people/alice/imports/STOP'), { state: 'queued', updatedAt: ts }),
    );
    await assertFails(
      updateDoc(doc(as('alice'), 'people/alice/imports/J1'), { written: 3, updatedAt: ts }),
    );
  });
  it('export records are read-only for their owner', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'people/alice/exports/E1')));
    await assertFails(getDoc(doc(as('bob'), 'people/alice/exports/E1')));
    await assertFails(setDoc(doc(as('alice'), 'people/alice/exports/E2'), { path: 'x' }));
  });
  it('a template project offline: project batch, then rules and starter tasks', async () => {
    let n = 0;
    const docs = planProjectFromTemplate(
      {
        template: BUILT_IN_TEMPLATES[1]!,
        projectId: 'TP',
        name: 'Goa',
        key: 'GOA',
        ownerId: 'bob',
        includeStarterTasks: true,
        newId: () => `n${++n}`,
      },
      ts,
    );
    const db = as('bob');
    await assertSucceeds(
      (async () => {
        const { writeBatch } = await import('firebase/firestore');
        const b1 = writeBatch(db);
        b1.set(doc(db, 'projects/TP'), docs.project);
        b1.set(doc(db, 'projects/TP/members/bob'), docs.ownerMember);
        await b1.commit();
        const b2 = writeBatch(db);
        for (const t of docs.tasks) b2.set(doc(db, `projects/TP/tasks/${t.id}`), t.doc);
        await b2.commit();
      })(),
    );
    // A client can't mark its own task as imported.
    await assertFails(
      setDoc(doc(as('alice'), 'projects/P/tasks/X'), {
        ...taskDoc({ creatorId: 'alice' }),
        origin: 'import',
        createdAt: ts,
        updatedAt: ts,
      }),
    );
  });
});

describe('storage: import uploads and exports', () => {
  const put = (pid: string, path: string, size: number, contentType: string): Promise<unknown> =>
    new Promise((ok, fail) => {
      storageAs(pid).ref(path).put(new Uint8Array(size), { contentType }).then(ok, fail);
    });
  it('owner uploads one JSON payload up to 5 MB', async () => {
    await assertSucceeds(put('alice', 'imports/alice/J1.json', 100, 'application/json'));
    await assertFails(put('bob', 'imports/alice/J2.json', 100, 'application/json'));
    await assertFails(
      put('alice', 'imports/alice/J3.json', 5 * 1024 * 1024 + 1, 'application/json'),
    );
    await assertFails(put('alice', 'imports/alice/J4.csv', 100, 'text/csv'));
    await assertFails(storageAs('alice').ref('imports/alice/J1.json').getDownloadURL());
  });
  it('exports are readable by their owner only and never client-written', async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      await c
        .storage()
        .ref('exports/alice/E1.csv')
        .put(new Uint8Array(10), { contentType: 'text/csv' });
    });
    await assertSucceeds(storageAs('alice').ref('exports/alice/E1.csv').getDownloadURL());
    await assertFails(storageAs('bob').ref('exports/alice/E1.csv').getDownloadURL());
    await assertFails(put('alice', 'exports/alice/E2.csv', 10, 'text/csv'));
  });
});
