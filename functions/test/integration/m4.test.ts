/**
 * M4 end to end on the emulators: rules run on a person's change (History as
 * "Automation", the causing person gets nothing, rule changes never start
 * rules, recent runs, the count gate), rules pause when a status goes, a
 * field delete clears values with History per task, the resumable import job
 * (numbers, parents, archived rows, relations, one Inbox row per assignee,
 * upload deleted, no duplicates on "Try again"), export (CSV guard, daily
 * count, retry reuse, limit) and templates (built-in and saved, rules that
 * named a person start paused).
 */
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:29199';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { getApps } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import {
  buildImportJob,
  defaultColumns,
  importTaskId,
  importUploadPath,
  type ExportResult,
  type ImportPayload,
} from '@karyavali/shared';
import {
  CallError,
  cleanup,
  clearFirestore,
  db,
  expectStatus,
  nextPhone,
  PROJECT_ID,
  signUp,
  waitFor,
  type TestUser,
} from './helpers';

let alice: TestUser; // owner
let bob: TestUser; // member
let carol: TestUser; // assignee via import

const P = 'm4p';
const bucket = () => getStorage(getApps()[0]).bucket(`${PROJECT_ID}.appspot.com`);
type Doc = Record<string, unknown>;
const get = async (path: string): Promise<Doc | null> => (await db.doc(path).get()).data() ?? null;
const audit = async (path: string): Promise<Doc[]> =>
  (await db.collection(`${path}/audit`).get()).docs.map((d) => d.data());
const inbox = async (pid: string): Promise<Doc[]> =>
  (await db.collection(`people/${pid}/inbox`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const waitDoc = (path: string, pred: (d: Doc) => boolean, what: string) =>
  waitFor(async () => {
    const d = await get(path);
    return d && pred(d) ? d : null;
  }, what);
const edit = (path: string, by: string, o: Doc) =>
  db.doc(path).update({ ...o, lastModifiedBy: by, updatedAt: FieldValue.serverTimestamp() });
const now = FieldValue.serverTimestamp();

function taskDoc(by: string, o: Doc = {}) {
  return {
    kind: 'task',
    title: 'Paint wall',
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
    createdAt: now,
    updatedAt: now,
    lastModifiedBy: by,
    ...o,
  };
}
function rule(by: string, o: Doc) {
  return {
    name: 'Rule',
    enabled: true,
    order: 'a0',
    conditions: [],
    state: 'active',
    pausedReason: null,
    createdAt: now,
    updatedAt: now,
    lastModifiedBy: by,
    ...o,
  };
}

beforeAll(async () => {
  await clearFirestore();
  [alice, bob, carol] = await Promise.all([
    signUp(nextPhone()),
    signUp(nextPhone()),
    signUp(nextPhone()),
  ]);
  await db.doc(`projects/${P}`).set({
    name: 'Reno',
    key: 'REN',
    nextNumber: 1,
    ownerId: alice.pid,
    memberIds: [alice.pid],
    columns: defaultColumns(),
    tags: { hot: { name: 'Hot', color: 'red' } },
    fieldDefs: {
      cost: {
        name: 'Cost',
        type: 'number',
        options: [],
        order: 'a0',
        createdAt: now,
        deletedAt: null,
      },
    },
    defaultCompletionMode: 'any',
    archived: false,
    createdAt: now,
    updatedAt: now,
    lastModifiedBy: alice.pid,
  });
  await db
    .doc(`projects/${P}/members/${alice.pid}`)
    .set({ role: 'owner', state: 'active', addedBy: alice.pid, addedAt: now, via: 'creator' });
  await db
    .doc(`projects/${P}/members/${bob.pid}`)
    .set({ role: 'member', state: 'active', addedBy: alice.pid, addedAt: now, via: 'invite' });
  await waitDoc(`projects/${P}`, (d) => (d.memberIds as string[]).length === 2, 'members');
}, 240_000);

afterAll(cleanup);

describe('automation rules', () => {
  it('runs on a person change, records Automation History, never loops', async () => {
    await db.doc(`projects/${P}/rules/r1`).set(
      rule(alice.pid, {
        name: 'Hand off',
        order: 'a0',
        trigger: { type: 'moved_to', columnId: 'doing' },
        actions: [
          { kind: 'assign', value: 'actor' },
          { kind: 'priority', value: 'high' },
          { kind: 'field', fieldId: 'cost', value: 5 },
        ],
      }),
    );
    // Would fire if rule changes started rules (priority changed by r1).
    await db.doc(`projects/${P}/rules/r2`).set(
      rule(alice.pid, {
        name: 'Urgent due',
        order: 'a1',
        trigger: { type: 'field_changed', field: 'priority' },
        actions: [{ kind: 'due', value: { mode: 'today' } }],
      }),
    );
    await db.doc(`projects/${P}/rules/r3`).set(
      rule(alice.pid, {
        name: 'Tell Alice',
        order: 'a2',
        trigger: { type: 'created' },
        actions: [{ kind: 'assign', value: alice.pid }],
      }),
    );
    await waitDoc(`projects/${P}`, (d) => d.activeRuleCount === 3, 'rule count');
    // bob creates a task: r3 assigns alice (she gets a rule-worded Inbox row).
    await db.doc(`projects/${P}/tasks/t1`).set(taskDoc(bob.pid));
    await waitDoc(
      `projects/${P}/tasks/t1`,
      (d) => (d.assigneeIds as string[]).includes(alice.pid),
      'r3 assigned',
    );
    const row = await waitFor(
      async () =>
        (await inbox(alice.pid)).find((x) => x.type === 'assigned' && x.taskId === 't1') ?? null,
      'rule assignment row',
    );
    expect((row.meta as Doc).ruleName).toBe('Tell Alice');
    expect(row.actorIds).toEqual([]);
    // bob moves it to Doing: r1 assigns bob, sets priority and Cost.
    await edit(`projects/${P}/tasks/t1`, bob.pid, {
      columnId: 'doing',
      statusCategory: 'in_progress',
    });
    const t = await waitDoc(`projects/${P}/tasks/t1`, (d) => d.priority === 'high', 'r1 ran');
    expect(t.assigneeIds).toEqual([alice.pid, bob.pid]);
    expect((t.fields as Doc).cost).toBe(5);
    const entries = await waitFor(async () => {
      const a = await audit(`projects/${P}/tasks/t1`);
      return a.filter((e) => e.actorKind === 'automation' && e.actorId === 'r1').length >= 3
        ? a
        : null;
    }, 'automation history');
    const assigned = entries.find((e) => e.actorId === 'r1' && e.type === 'assignee_added');
    expect(assigned?.meta).toMatchObject({
      ruleName: 'Hand off',
      causeActorId: bob.pid,
      causeType: 'moved_to',
      causeStatusName: 'In progress',
    });
    expect(entries.some((e) => e.field === 'custom:cost' && e.actorKind === 'automation')).toBe(
      true,
    );
    await new Promise((r) => setTimeout(r, 3000));
    expect((await get(`projects/${P}/tasks/t1`))?.dueAt ?? null).toBeNull(); // r2 never ran
    expect((await inbox(bob.pid)).some((x) => x.type === 'assigned' && x.taskId === 't1')).toBe(
      false,
    );
    const runs = await db.collection(`projects/${P}/rules/r1/runs`).get();
    expect(runs.size).toBe(1);
    expect(runs.docs[0]?.get('outcome')).toBe('done');
  });

  it('pauses rules whose status is deleted and tells the Owner', async () => {
    const project = (await get(`projects/${P}`)) as Doc;
    const columns = (project.columns as Doc[]).filter((c) => c.id !== 'doing');
    await edit(`projects/${P}`, alice.pid, { columns, columnMoves: { doing: 'todo' } });
    const r1 = await waitDoc(`projects/${P}/rules/r1`, (d) => d.state === 'paused', 'r1 paused');
    expect(r1.pausedReason).toEqual({ code: 'status_deleted', label: 'In progress' });
    await waitFor(
      async () => (await inbox(alice.pid)).find((x) => x.type === 'rule_paused') ?? null,
      'rule paused row',
    );
    await waitDoc(`projects/${P}`, (d) => d.activeRuleCount === 2, 'count after pause');
    // The bulk move out of Doing started no rules (t1 was in Doing).
    const t = (await get(`projects/${P}/tasks/t1`)) as Doc;
    expect(t.columnId).toBe('todo');
  });

  it('deleting a field clears values with History on each task', async () => {
    await edit(`projects/${P}`, alice.pid, {
      'fieldDefs.cost.deletedAt': FieldValue.serverTimestamp(),
    });
    await waitDoc(
      `projects/${P}/tasks/t1`,
      (d) => !(d.fields as Doc | undefined)?.cost,
      'cost cleared',
    );
    const e = await waitFor(
      async () =>
        (await audit(`projects/${P}/tasks/t1`)).find((x) => x.type === 'field_deleted') ?? null,
      'field_deleted history',
    );
    expect(e).toMatchObject({ actorId: alice.pid, field: 'custom:cost', old: 5 });
    expect((e.meta as Doc).fieldName).toBe('Cost');
  });
});

describe('import', () => {
  const importId = 'imp1';
  const payload = (): ImportPayload => ({
    format: 'karyavali-import',
    version: 1,
    fileName: 'jira.csv',
    sourceKind: 'jira_csv',
    timeZone: 'Asia/Kolkata',
    target: { kind: 'new', projectId: 'm4imp', name: 'ABC', key: 'ABC' },
    addPeopleAsMembers: false,
    statuses: [
      { ref: 's1', name: 'To Do', category: 'open' },
      { ref: 's2', name: 'Done', category: 'done' },
    ],
    tags: [{ ref: 't1', name: 'web', color: 'blue' }],
    fields: [{ ref: 'f1', name: 'Room', type: 'select', options: ['Kitchen'] }],
    people: [{ ref: 'p1', personId: carol.pid }],
    tasks: [
      {
        row: 1,
        title: 'Fix login',
        notes: 'n',
        statusRef: 's1',
        priority: 'urgent',
        tagRefs: ['t1'],
        assigneeRefs: ['p1'],
        dueDate: '2026-12-12',
        startDate: null,
        parentRow: null,
        fields: { f1: 'Kitchen' },
        checklist: [{ text: 'a', done: true }],
        importRef: 'ABC-1',
        archived: false,
      },
      {
        row: 2,
        title: 'Write tests',
        notes: '',
        statusRef: 's1',
        priority: null,
        tagRefs: [],
        assigneeRefs: ['p1'],
        dueDate: null,
        startDate: null,
        parentRow: 1,
        fields: {},
        checklist: [],
        importRef: 'ABC-2',
        archived: false,
      },
      {
        row: 3,
        title: 'Old one',
        notes: '',
        statusRef: 's2',
        priority: null,
        tagRefs: [],
        assigneeRefs: [],
        dueDate: null,
        startDate: null,
        parentRow: null,
        fields: {},
        checklist: [],
        importRef: 'ABC-3',
        archived: true,
      },
    ],
    relations: [{ fromRow: 1, toRow: 3, type: 'blocked_by' }],
    skipped: 1,
    problems: [{ code: 'no_title', row: 4 }],
  });

  it('writes the project, tasks, relations and one Inbox row per assignee', async () => {
    const p = payload();
    await bucket()
      .file(importUploadPath(alice.pid, importId))
      .save(JSON.stringify(p), { contentType: 'application/json' });
    const job = { ...buildImportJob(p, 'ABC'), createdAt: now, updatedAt: now };
    await db.doc(`people/${alice.pid}/imports/${importId}`).set(job);
    const done = await waitDoc(
      `people/${alice.pid}/imports/${importId}`,
      (d) => d.state === 'done' || d.state === 'stopped',
      'import done',
    );
    expect(done.state).toBe('done');
    expect(done.written).toBe(3);
    const project = (await get('projects/m4imp')) as Doc;
    expect(project.ownerId).toBe(alice.pid);
    expect((project.columns as Doc[]).map((c) => c.name)).toEqual(['To Do', 'Done']);
    const t1 = (await get(`projects/m4imp/tasks/${importTaskId(importId, 1)}`)) as Doc;
    expect(t1).toMatchObject({
      number: 1,
      origin: 'import',
      importRef: 'ABC-1',
      priority: 'urgent',
      assigneeIds: [carol.pid],
      dueDate: '2026-12-12',
    });
    expect(Object.values(t1.fields as Doc)).toEqual(['o1']);
    const t2 = (await get(`projects/m4imp/tasks/${importTaskId(importId, 2)}`)) as Doc;
    expect(t2.ancestorIds).toEqual([importTaskId(importId, 1)]);
    expect((await get(`projects/m4imp/tasks/${importTaskId(importId, 3)}`))?.archived).toBe(true);
    expect(
      (await audit(`projects/m4imp/tasks/${importTaskId(importId, 1)}`)).map((e) => e.type),
    ).toContain('task_imported');
    await waitDoc(
      `projects/m4imp/tasks/${importTaskId(importId, 3)}`,
      (d) => d.number === 3,
      'numbers',
    );
    await waitFor(
      async () =>
        (await db.collection(`projects/m4imp/tasks/${importTaskId(importId, 3)}/links`).get())
          .size === 1 || null,
      'inverse relation',
    );
    const rows = (await inbox(carol.pid)).filter((x) => x.type === 'import_assigned');
    expect(rows).toHaveLength(1);
    expect((rows[0]?.meta as Doc).taskCount).toBe(2);
    expect((await inbox(carol.pid)).some((x) => x.type === 'assigned')).toBe(false);
    expect((await inbox(alice.pid)).some((x) => x.type === 'import_done')).toBe(true);
    const [exists] = await bucket().file(importUploadPath(alice.pid, importId)).exists();
    expect(exists).toBe(false);
  });

  it('"Try again" never duplicates tasks', async () => {
    const p = payload();
    await bucket()
      .file(importUploadPath(alice.pid, importId))
      .save(JSON.stringify(p), { contentType: 'application/json' });
    await db.doc(`people/${alice.pid}/imports/${importId}`).update({ state: 'stopped' });
    await db.doc(`people/${alice.pid}/imports/${importId}`).update({ state: 'queued' });
    await waitDoc(
      `people/${alice.pid}/imports/${importId}`,
      (d) => d.state === 'done' && d.attempts === 1 && d.runEventId !== undefined,
      'redone',
    );
    await new Promise((r) => setTimeout(r, 1500));
    expect((await db.collection('projects/m4imp/tasks').get()).size).toBe(3);
    expect((await get('projects/m4imp'))?.nextNumber).toBe(4);
  });

  it('a payload for a project the caller does not own stops', async () => {
    const p = { ...payload(), target: { kind: 'existing' as const, projectId: P } };
    await bucket()
      .file(importUploadPath(bob.pid, 'imp2'))
      .save(JSON.stringify(p), { contentType: 'application/json' });
    await db
      .doc(`people/${bob.pid}/imports/imp2`)
      .set({ ...buildImportJob(p, 'Reno'), createdAt: now, updatedAt: now });
    const j = await waitDoc(
      `people/${bob.pid}/imports/imp2`,
      (d) => d.state === 'stopped',
      'stopped',
    );
    expect(j.stopCode).toBe('not_owner');
    await waitFor(
      async () => (await inbox(bob.pid)).find((x) => x.type === 'import_stopped') ?? null,
      'stopped row',
    );
  });
});

describe('export', () => {
  it('makes a CSV with the formula guard, counts it, and reuses it on retry', async () => {
    await db.doc(`projects/${P}/tasks/t9`).set(taskDoc(alice.pid, { title: '=1+1', order: 'a9' }));
    await waitDoc(`projects/${P}/tasks/t9`, (d) => typeof d.number === 'number', 'numbered');
    const r = await bob.call<ExportResult>('exportData', {
      scope: 'project',
      projectId: P,
      format: 'csv',
      includeArchived: true,
    });
    expect(r.fileName).toMatch(/^REN-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(r.countToday).toBe(1);
    const [buf] = await bucket().file(r.path).download();
    const text = buf.toString('utf8');
    expect(text.startsWith('﻿ID,Title,Status,Status type')).toBe(true);
    expect(text).toContain("'=1+1");
    expect(text).not.toMatch(/\+91\d{6,}/);
    const again = await bob.call<ExportResult>('exportData', {
      scope: 'project',
      projectId: P,
      format: 'csv',
      retryExportId: r.exportId,
    });
    expect(again).toMatchObject({ reused: true, path: r.path, countToday: 1 });
    const json = await alice.call<ExportResult>('exportData', {
      scope: 'all',
      format: 'json',
      includeActivity: true,
    });
    const [jbuf] = await bucket().file(json.path).download();
    const doc = JSON.parse(jbuf.toString('utf8')) as {
      format: string;
      projects: { id: string; rules?: unknown[] }[];
    };
    expect(doc.format).toBe('karyavali');
    expect(doc.projects.find((p) => p.id === P)?.rules?.length).toBe(3);
  });

  it('refuses outsiders and the 11th export of the day', async () => {
    await expectStatus(
      carol.call('exportData', { scope: 'project', projectId: P, format: 'csv' }),
      'FAILED_PRECONDITION',
    );
    const person = (await get(`people/${bob.pid}`)) as Doc;
    await db
      .doc(`people/${bob.pid}`)
      .update({ exportCount: { date: (person.exportCount as Doc).date, n: 10 } });
    try {
      await bob.call('exportData', { scope: 'project', projectId: P, format: 'csv' });
      throw new Error('should fail');
    } catch (err) {
      expect((err as CallError).status).toBe('FAILED_PRECONDITION');
    }
  });
});

describe('templates', () => {
  it('creates a project from a built-in template with starter tasks', async () => {
    const r = await bob.call<{ tasks: number }>('createProjectFromTemplate', {
      templateKey: 'trip',
      projectId: 'm4trip',
      name: 'Goa',
      key: 'GOA',
      includeStarterTasks: true,
    });
    expect(r.tasks).toBe(5);
    const tasks = await db.collection('projects/m4trip/tasks').get();
    expect(tasks.size).toBe(5);
    const first = tasks.docs[0]?.id as string;
    await waitDoc(
      `projects/m4trip/tasks/${first}`,
      (d) => typeof d.number === 'number',
      'starter numbered',
    );
    const h = await audit(`projects/m4trip/tasks/${first}`);
    expect(h.map((e) => e.type)).toEqual(['created_from_template']);
  });

  it('writes a built-in in the creator language (D16)', async () => {
    await bob.call('createProjectFromTemplate', {
      templateKey: 'home',
      projectId: 'm4homede',
      name: 'Wohnung',
      key: 'WHG',
      includeStarterTasks: false,
      locale: 'de',
    });
    const p = await db.doc('projects/m4homede').get();
    const cols = (p.get('columns') as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(['Offen', 'In Arbeit', 'Erledigt']);
  });

  it('saves as template (Owner only); person-naming rules start paused in new projects', async () => {
    await db.doc(`projects/${P}/rules/r4`).set(
      rule(alice.pid, {
        name: 'Give Bob',
        order: 'a3',
        trigger: { type: 'created' },
        actions: [{ kind: 'assign', value: bob.pid }],
      }),
    );
    await expectStatus(
      bob.call('saveProjectAsTemplate', { projectId: P, name: 'Reno' }),
      'FAILED_PRECONDITION',
    );
    const saved = await alice.call<{ templateId: string; rules: number }>('saveProjectAsTemplate', {
      projectId: P,
      name: 'Reno',
      includeOpenTasks: false,
    });
    expect(saved.rules).toBe(3); // r1 points at the deleted Doing status: not saved
    const tpl = (await get(`people/${alice.pid}/templates/${saved.templateId}`)) as Doc;
    expect((tpl.rules as Doc[]).find((x) => x.name === 'Give Bob')?.needsPerson).toBe(true);
    const r = await alice.call<{ pausedRules: number }>('createProjectFromTemplate', {
      templateId: saved.templateId,
      projectId: 'm4reno2',
      name: 'Reno 2',
      key: 'RE2',
      includeStarterTasks: false,
    });
    expect(r.pausedRules).toBeGreaterThanOrEqual(1);
    const rules = await db.collection('projects/m4reno2/rules').get();
    const giveBob = rules.docs.find((d) => d.get('name') === 'Give Bob');
    expect(giveBob?.get('pausedReason')).toEqual({ code: 'needs_person', label: null });
    expect(
      (await inbox(alice.pid)).filter((x) => x.type === 'rule_paused' && x.projectId === 'm4reno2'),
    ).toEqual([]);
    await expectStatus(
      alice.call('saveProjectAsTemplate', { projectId: P, name: 'reno', includeOpenTasks: false }),
      'FAILED_PRECONDITION',
    );
  });
});
