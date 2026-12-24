/**
 * KD-56 (KD-48 slice 1): no limit on rule runs. End to end on the emulators: a
 * rule runs 300 times in an hour and stays on; a completion the server makes
 * after a rule's write never starts rules. Called directly (a project that is
 * not in the database, so the triggers leave it alone): two deliveries of one
 * event write once, and a late delivery still finds its run record after many
 * runs. Last, the one-time script that switches rules paused with too_often on.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { defaultColumns } from '@karyavali/shared';
import { clearRuleCache, runRulesForWrite } from '../../src/automation/service';
import { resumePausedRules } from '../../src/automation/resume-paused';
import { cleanup, clearFirestore, db, PROJECT_ID, waitFor } from './helpers';

type Doc = Record<string, unknown>;
const OWNER = 'kd56owner';
const BOB = 'kd56bob';
const DAY = 86_400_000;
const now = FieldValue.serverTimestamp();
const get = async (path: string): Promise<Doc | null> => (await db.doc(path).get()).data() ?? null;

const project = (o: Doc = {}): Doc => ({
  name: 'Busy',
  key: 'BSY',
  nextNumber: 1,
  ownerId: OWNER,
  memberIds: [OWNER, BOB],
  columns: defaultColumns(),
  tags: {},
  fieldDefs: {},
  defaultCompletionMode: 'any',
  archived: false,
  createdAt: now,
  updatedAt: now,
  lastModifiedBy: OWNER,
  ...o,
});
const task = (o: Doc = {}): Doc => ({
  kind: 'task',
  title: 'Paint wall',
  description: '',
  columnId: 'todo',
  statusCategory: 'open',
  order: 'a0',
  priority: null,
  tagIds: [],
  assigneeIds: [],
  responsibleIds: [OWNER],
  ancestorIds: [],
  completion: { mode: 'any', doneBy: {} },
  creatorId: OWNER,
  archived: false,
  deletedAt: null,
  parentId: null,
  createdAt: now,
  updatedAt: now,
  lastModifiedBy: OWNER,
  ...o,
});
const rule = (o: Doc): Doc => ({
  name: 'Rule',
  enabled: true,
  order: 'a0',
  conditions: [],
  state: 'active',
  pausedReason: null,
  createdAt: now,
  updatedAt: now,
  lastModifiedBy: OWNER,
  ...o,
});
async function seedProject(id: string, rules: Record<string, Doc>, o: Doc = {}) {
  await db.doc(`projects/${id}`).set(project(o));
  for (const [r, d] of Object.entries(rules)) await db.doc(`projects/${id}/rules/${r}`).set(d);
  const n = Object.keys(rules).length;
  await waitFor(
    async () => (await get(`projects/${id}`))?.activeRuleCount === n,
    `${id} rule count`,
  );
}

beforeAll(clearFirestore);
afterAll(cleanup);

describe('rules in a real project', () => {
  it('a rule runs 300 times in an hour, stays on and is not written to', async () => {
    await seedProject('kd56busy', {
      r1: rule({ trigger: { type: 'created' }, actions: [{ kind: 'priority', value: 'high' }] }),
    });
    const ruleRef = db.doc('projects/kd56busy/rules/r1');
    const before = await ruleRef.get();
    const tasks = db.collection('projects/kd56busy/tasks');
    for (let i = 0; i < 300; i += 100) {
      const batch = db.batch();
      for (let j = i; j < i + 100; j++) batch.set(tasks.doc(`t${j}`), task({ number: j + 1 }));
      await batch.commit();
    }
    await waitFor(
      async () => (await tasks.where('priority', '==', 'high').count().get()).data().count === 300,
      'all 300 tasks changed by the rule',
      270_000,
    );
    const after = await ruleRef.get();
    expect(after.data()).toMatchObject({ enabled: true, state: 'active', pausedReason: null });
    expect(after.updateTime?.isEqual(before.updateTime!)).toBe(true);
    expect((await ruleRef.collection('runs').count().get()).data().count).toBe(300);
  }, 300_000);

  it('a completion caused by a rule starts no rules; one by a person does', async () => {
    await seedProject('kd56all', {
      hand: rule({
        name: 'Hand to Bob',
        trigger: { type: 'moved_to', columnId: 'doing' },
        actions: [{ kind: 'assign', value: BOB }],
      }),
      done: rule({
        name: 'When done',
        order: 'a1',
        trigger: { type: 'completed' },
        actions: [{ kind: 'due', value: { mode: 'today' } }],
      }),
    });
    // Everyone has to complete it. Bob did his part, and nobody is assigned now.
    const everyone = (doneBy: Doc) => ({ completion: { mode: 'all', doneBy } });
    const byRule = db.doc('projects/kd56all/tasks/byRule');
    const byPerson = db.doc('projects/kd56all/tasks/byPerson');
    await byRule.set(
      task({
        number: 1,
        columnId: 'done',
        statusCategory: 'done',
        ...everyone({ [BOB]: Timestamp.now() }),
      }),
    );
    await byPerson.set(
      task({ number: 2, assigneeIds: [BOB], responsibleIds: [BOB], ...everyone({}) }),
    );
    // Moved back by a person, done marks kept. The rule assigns Bob, everyone assigned has done
    // their part, so the server completes the task.
    await byRule.update({ columnId: 'doing', statusCategory: 'in_progress', updatedAt: now });
    await waitFor(async () => {
      const d = (await byRule.get()).data() as Doc;
      return (d.assigneeIds as string[]).includes(BOB) && d.columnId === 'done';
    }, 'completed after the rule assigned Bob');
    await byPerson.update({
      [`completion.doneBy.${BOB}`]: now,
      lastModifiedBy: BOB,
      updatedAt: now,
    });
    await waitFor(
      async () => (await byPerson.get()).get('dueAt') != null,
      'the "completed" rule after a person completed it',
    );
    await new Promise((r) => setTimeout(r, 3000));
    const t = (await byRule.get()).data() as Doc;
    expect(t.assigneeIds).toEqual([BOB]);
    expect(t.dueAt ?? null).toBeNull();
    const runs = await db.collection('projects/kd56all/rules/done/runs').get();
    expect(runs.docs.map((d) => d.get('taskId') as string)).toEqual(['byPerson']);
    // The next change by a person starts rules again.
    await byRule.update({ columnId: 'todo', statusCategory: 'open', updatedAt: now });
    await byRule.update({ columnId: 'done', statusCategory: 'done', updatedAt: now });
    await waitFor(async () => (await byRule.get()).get('dueAt') != null, 'rule after a person');
  });
});

describe('repeated deliveries of one event', () => {
  const P = 'kd56direct';
  const data = project({ activeRuleCount: 1, rulesVersion: 1 });
  const taskRef = (id: string) => db.doc(`projects/${P}/tasks/${id}`);
  const runsCol = db.collection(`projects/${P}/rules/r1/runs`);
  /** One delivery of "a person moved this task to Doing". */
  const deliver = (eventId: string, id: string) =>
    runRulesForWrite(db, {
      eventId,
      projectId: P,
      taskId: id,
      before: task(),
      after: task({ columnId: 'doing', statusCategory: 'in_progress' }),
      project: data,
    });
  const seedTask = (id: string) =>
    taskRef(id).set(task({ number: 1, columnId: 'doing', statusCategory: 'in_progress' }));

  beforeAll(async () => {
    clearRuleCache();
    await db.doc(`projects/${P}/rules/r1`).set(
      rule({
        trigger: { type: 'moved_to', columnId: 'doing' },
        actions: [{ kind: 'priority', value: 'high' }],
      }),
    );
  });

  it('at the same moment: the change is written once', async () => {
    for (let i = 0; i < 5; i++) {
      await seedTask(`same${i}`);
      await Promise.all(Array.from({ length: 4 }, () => deliver(`same-ev${i}`, `same${i}`)));
      const runs = await runsCol.where('taskId', '==', `same${i}`).get();
      expect(runs.size).toBe(1);
      const run = runs.docs[0]!;
      expect(run.get('outcome')).toBe('done');
      // A second write would have replaced the record.
      expect(run.updateTime.isEqual(run.createTime)).toBe(true);
      expect((await taskRef(`same${i}`).get()).get('priority')).toBe('high');
    }
  });

  it('after many newer runs: a late delivery does not undo a later change', async () => {
    await seedTask('late');
    await deliver('late-ev', 'late');
    expect((await taskRef('late').get()).get('priority')).toBe('high');
    // Newer runs of the same rule, as a large change leaves them.
    const batch = db.batch();
    for (let i = 0; i < 60; i++)
      batch.set(runsCol.doc(`newer${i}`), {
        at: Timestamp.fromMillis(Date.now() + 1000 + i),
        taskId: 'x',
        outcome: 'done',
      });
    await batch.commit();
    clearRuleCache();
    await seedTask('next');
    await deliver('next-ev', 'next');
    await taskRef('late').update({ priority: 'low', updatedAt: now });
    await deliver('late-ev', 'late');
    expect((await taskRef('late').get()).get('priority')).toBe('low');
  });

  it('run records are deleted once they are a day old, except the newest 50', async () => {
    const old = db.batch();
    for (let i = 0; i < 60; i++)
      old.set(runsCol.doc(`old${String(i).padStart(2, '0')}`), {
        at: Timestamp.fromMillis(Date.now() - DAY - 60_000 * (i + 1)),
        taskId: 'x',
        outcome: 'done',
      });
    await old.commit();
    const ids = async () => (await runsCol.get()).docs.map((d) => d.id);
    const recent = (await ids()).filter((id) => !id.startsWith('old'));
    clearRuleCache();
    await seedTask('trim');
    await deliver('trim-ev', 'trim');
    const left = await ids();
    expect(left).toEqual(expect.arrayContaining(recent));
    const oldLeft = left.filter((id) => id.startsWith('old'));
    expect(oldLeft).toHaveLength(50);
    expect(oldLeft).toContain('old00');
    expect(oldLeft).not.toContain('old59');
  });
});

describe('rules paused before KD-56', () => {
  const functionsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const script = (...args: string[]) =>
    execFileSync(process.execPath, ['scripts/rules-resume.mjs', '--project', ...args], {
      cwd: functionsDir,
      encoding: 'utf8',
      stdio: 'pipe',
    });

  it('the script switches on only those paused with too_often, once', async () => {
    await clearFirestore();
    const P = 'kd56paused';
    const base = {
      trigger: { type: 'created' },
      actions: [{ kind: 'priority', value: 'high' }],
      runWindow: { startMs: Date.now(), count: 100 },
      lastRunAt: now,
    };
    const paused = (code: string, label: string | null = null) => ({
      state: 'paused',
      pausedReason: { code, label },
    });
    await db.doc(`projects/${P}`).set(project());
    const rules: Record<string, Doc> = {
      often: rule({ ...base, ...paused('too_often') }),
      offOften: rule({ ...base, ...paused('too_often'), enabled: false }),
      broken: rule({ ...base, ...paused('status_deleted', 'Review') }),
      off: rule({ ...base, enabled: false }),
      on: rule(base),
    };
    for (const [id, d] of Object.entries(rules)) await db.doc(`projects/${P}/rules/${id}`).set(d);
    await waitFor(async () => (await get(`projects/${P}`))?.activeRuleCount === 1, 'one rule on');
    const states = async () =>
      Object.fromEntries(
        (await db.collection(`projects/${P}/rules`).get()).docs.map((d) => [
          d.id,
          [d.get('enabled'), d.get('state'), d.get('pausedReason.code') ?? '-'].join(' '),
        ]),
      );
    const before = await states();

    // Refuses to run without a project, or on another project than it was made for.
    expect(() => script('')).toThrow();
    expect(() => script('karyavali-prod')).toThrow(); // the emulator is set: demo-* only
    // Dry run by default.
    expect(script(PROJECT_ID)).toContain('to switch on 1 · written 0');
    expect(await states()).toEqual(before);

    const updatedAt = (await get(`projects/${P}/rules/often`))?.updatedAt;
    expect(script(PROJECT_ID, '--write')).toContain('to switch on 1 · written 1');
    expect(await states()).toEqual({ ...before, often: 'true active -' });
    expect((await get(`projects/${P}/rules/often`))?.updatedAt).toEqual(updatedAt);
    // The project counts it again, so it runs.
    await waitFor(async () => (await get(`projects/${P}`))?.activeRuleCount === 2, 'two rules on');

    expect(await resumePausedRules(db, { write: true })).toEqual({
      projects: 1,
      rules: 5,
      off: 2,
      on: 2,
      otherPause: 1,
      todo: 0,
      written: 0,
      skipped: 0,
    });
  });
});
