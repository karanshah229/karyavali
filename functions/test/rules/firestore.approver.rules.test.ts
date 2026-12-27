/**
 * KD-94: only the approver takes a task into Done. Every role, both levels and every way in, what
 * a person may choose, and room under the limit of 1,000 expressions.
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
  deleteField,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { defaultColumns } from '@karyavali/shared';

let env: RulesTestEnvironment;
const ts = serverTimestamp();
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:28080').split(':');
const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-karyavali',
    firestore: {
      host: host as string,
      port: Number(port),
      rules: readFileSync(resolve(__dirname, '../../../firestore.rules'), 'utf8'),
    },
  });
});
afterAll(async () => {
  await env.cleanup();
});

const seed = (docs: Record<string, object>) =>
  env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore() as unknown as Firestore;
    const batch = writeBatch(db);
    for (const [path, data] of Object.entries(docs)) batch.set(doc(db, path), data);
    await batch.commit();
  });

const task = (o: Record<string, unknown> = {}) => ({
  kind: 'task',
  title: 'Task',
  description: '',
  columnId: 'todo',
  statusCategory: 'open',
  order: 'a0',
  priority: null,
  tagIds: [],
  assigneeIds: ['asha', 'dave'],
  responsibleIds: ['asha', 'dave'],
  completion: { mode: 'any', doneBy: {} },
  creatorId: 'bob',
  archived: false,
  deletedAt: null,
  parentId: null,
  ancestorIds: [],
  checklist: [],
  lastModifiedBy: 'bob',
  ...o,
});
const project = (o: Record<string, unknown> = {}) => ({
  name: 'Home',
  key: 'HOME',
  description: '',
  ownerId: 'olga',
  memberIds: ['asha', 'bob', 'olga', 'pend', 'ravi', 'vera'],
  columns: defaultColumns(),
  tags: {},
  defaultCompletionMode: 'any',
  nextNumber: 5,
  archived: false,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  lastModifiedBy: 'olga',
  ...o,
});

/**
 * olga owner; asha, bob and ravi Members; vera a Viewer; pend a Member who is not on Karyavali yet;
 * dave is assigned from outside. asha is assigned too, bob made the task.
 */
const home = (p: Record<string, unknown> = {}, t: Record<string, unknown> = {}) =>
  seed({
    'projects/P': project(p),
    'projects/P/members/olga': { role: 'owner', state: 'active' },
    'projects/P/members/asha': { role: 'member', state: 'active' },
    'projects/P/members/bob': { role: 'member', state: 'active' },
    'projects/P/members/ravi': { role: 'member', state: 'active' },
    'projects/P/members/vera': { role: 'viewer', state: 'active' },
    'projects/P/members/pend': { role: 'member', state: 'pending' },
    'projects/P/tasks/T': task(t),
  });
beforeEach(async () => {
  await env.clearFirestore();
});

const stamp = (pid: string) => ({ lastModifiedBy: pid, updatedAt: ts });
const change = (pid: string, o: Record<string, unknown>, id = 'T') =>
  updateDoc(doc(as(pid), `projects/P/tasks/${id}`), { ...stamp(pid), ...o });
const choose = (pid: string, approver: unknown) => change(pid, { approver, approverBy: pid });
const finish = (pid: string, more: Record<string, unknown> = {}) =>
  change(pid, {
    columnId: 'done',
    statusCategory: 'done',
    order: 'a1',
    [`completion.doneBy.${pid}`]: ts,
    ...more,
  });
const EVERYONE = ['olga', 'asha', 'bob', 'ravi', 'dave'];

/** Only these people can finish T; the others can still say they have finished. */
async function onlyFinishes(who: string[]) {
  for (const pid of EVERYONE.filter((p) => !who.includes(p))) await assertFails(finish(pid));
  for (const pid of who) {
    await assertSucceeds(finish(pid));
    await seed({ 'projects/P/tasks/T': task() });
  }
}

describe('who finishes a task', () => {
  it('without an approver: everyone who could before', async () => {
    await home();
    for (const pid of EVERYONE) {
      await seed({ 'projects/P/tasks/T': task() });
      await assertSucceeds(finish(pid));
    }
  });

  for (const [name, p, t] of [
    ['the project', { approver: 'ravi' }, {}],
    ["the Owner's account", { ownerApprover: 'ravi' }, {}],
    ['the task', {}, { approver: 'ravi' }],
    ['the task, over the project', { approver: 'bob' }, { approver: 'ravi' }],
    ['the project, over the account', { approver: 'ravi', ownerApprover: 'bob' }, {}],
  ] as const)
    it(`only the approver named by ${name}`, async () => {
      await home(p, t);
      for (const pid of ['olga', 'asha', 'bob', 'dave']) await assertFails(finish(pid));
      await assertSucceeds(finish('ravi'));
    });

  it('"No approver" on a level switches off what is above it', async () => {
    await home({ approver: 'none', ownerApprover: 'ravi' });
    await assertSucceeds(finish('dave'));
    await home({ approver: 'ravi' }, { approver: 'none' });
    await assertSucceeds(finish('dave'));
  });

  it('an approver finishes their own task', async () => {
    await home({ approver: 'asha' });
    await onlyFinishes(['asha']);
  });

  for (const [who, approver] of [
    ['is a Viewer', 'vera'],
    ['is not on Karyavali yet', 'pend'],
    ['left the project', 'gone'],
    ['is only assigned to the task', 'dave'],
  ] as const)
    it(`the Owner while the approver ${who}`, async () => {
      await home({ approver });
      await onlyFinishes(['olga']);
      await assertFails(finish('vera'));
    });

  it('others can still finish their part, take it back, and move it anywhere else', async () => {
    await home({ approver: 'ravi' });
    for (const pid of ['asha', 'dave', 'bob']) {
      await assertSucceeds(change(pid, { [`completion.doneBy.${pid}`]: ts }));
      await assertSucceeds(change(pid, { [`completion.doneBy.${pid}`]: deleteField() }));
      await assertSucceeds(
        change(pid, { columnId: 'doing', statusCategory: 'in_progress', order: 'a2' }),
      );
    }
  });

  it('a task that is done stays editable, and can be opened again', async () => {
    const done = { columnId: 'done', statusCategory: 'done' };
    await home({ approver: 'ravi' }, done);
    await assertSucceeds(change('dave', { title: 'New' }));
    await assertSucceeds(change('asha', { columnId: 'done2', statusCategory: 'done' }));
    await assertSucceeds(change('dave', { columnId: 'todo', statusCategory: 'open' }));
    await assertFails(finish('dave'));
  });

  it('nobody takes the approver off and finishes in one save', async () => {
    await home({}, { approver: 'ravi' });
    for (const pid of ['olga', 'bob']) {
      await assertFails(finish(pid, { approver: 'none', approverBy: pid }));
      await assertFails(finish(pid, { approver: pid, approverBy: pid }));
    }
  });
});

describe('creating a task', () => {
  const create = (pid: string, o: Record<string, unknown> = {}) =>
    setDoc(doc(as(pid), 'projects/P/tasks/N'), {
      ...task({ creatorId: pid, assigneeIds: [], responsibleIds: [pid], ...o }),
      ...stamp(pid),
      createdAt: ts,
    });
  const done = { columnId: 'done', statusCategory: 'done' };

  it('straight into Done is for the approver', async () => {
    await home({ approver: 'ravi' });
    for (const pid of ['olga', 'bob']) await assertFails(create(pid, done));
    await assertSucceeds(create('bob'));
    await env.clearFirestore();
    await home({ approver: 'ravi' });
    await assertSucceeds(create('ravi', done));
  });

  it('a subtask by an assignee as well', async () => {
    const below = { parentId: 'T', ancestorIds: ['T'], inheritedIds: ['asha', 'dave'] };
    await home({ approver: 'ravi' });
    await assertFails(create('dave', { ...below, ...done }));
    await assertSucceeds(create('dave', below));
  });

  it('never with an approver or sent back: that is chosen right after', async () => {
    await home();
    await assertFails(create('olga', { approver: 'ravi' }));
    await assertFails(create('bob', { sentBack: { by: 'bob', at: ts, reason: null } }));
    await assertSucceeds(create('bob'));
  });
});

describe('choosing the approver', () => {
  it('on a task: the Owner, and its creator while nobody above names one', async () => {
    await home();
    for (const pid of ['asha', 'ravi', 'dave']) await assertFails(choose(pid, pid));
    for (const approver of ['ravi', 'pend', 'none', null, 'bob'])
      await assertSucceeds(choose('bob', approver));
    await assertFails(choose('bob', 'stranger'));
    await assertFails(choose('bob', 7));
    await assertSucceeds(choose('olga', 'olga'));
  });

  it('on a task: what the Owner chose, its creator does not change', async () => {
    await home();
    await assertSucceeds(choose('bob', 'ravi'));
    await assertSucceeds(choose('olga', 'ravi'));
    await assertFails(choose('bob', 'none'));
    await assertFails(change('bob', { approverBy: 'bob' }));
    await assertSucceeds(choose('olga', null));
    await assertSucceeds(choose('bob', 'none'));
  });

  it('on a task: says who chose it', async () => {
    await home();
    await assertFails(change('olga', { approver: 'ravi' }));
    await assertFails(change('olga', { approver: 'ravi', approverBy: 'bob' }));
  });

  it('on a task: only the Owner once the project or the account names one', async () => {
    for (const p of [{ approver: 'ravi' }, { ownerApprover: 'ravi' }]) {
      await home(p);
      for (const pid of ['bob', 'ravi', 'asha', 'dave']) await assertFails(choose(pid, 'none'));
      await assertSucceeds(choose('olga', 'none'));
    }
  });

  it('not a creator who is assigned to it, or to a task above it', async () => {
    await home({}, { assigneeIds: ['bob'], approver: 'ravi', approverBy: 'bob' });
    await assertFails(choose('bob', 'none'));
    await home({}, { inheritedIds: ['bob'], approver: 'ravi', approverBy: 'bob' });
    await assertFails(choose('bob', 'none'));
  });

  it('on a project: only the Owner, one of its people; and it outlives them', async () => {
    await home();
    const set = (pid: string, o: Record<string, unknown>) =>
      updateDoc(doc(as(pid), 'projects/P'), { ...stamp(pid), ...o });
    for (const approver of ['ravi', 'olga', 'pend', 'none', null])
      await assertSucceeds(set('olga', { approver }));
    await assertFails(set('olga', { approver: 'stranger' }));
    await assertFails(set('olga', { ownerApprover: 'olga' }));
    await assertFails(set('olga', { cannotApprove: ['ravi'] }));
    for (const pid of ['bob', 'vera', 'dave']) await assertFails(set(pid, { approver: pid }));
    await seed({ 'projects/P': project({ approver: 'gone' }) });
    await assertSucceeds(set('olga', { name: 'House' }));
    await assertFails(set('olga', { approver: 'gone2' }));
  });
});

describe('sending back', () => {
  const back = (pid: string, o: Record<string, unknown> = {}) =>
    change(pid, {
      'completion.doneBy': {},
      sentBack: { by: pid, at: ts, reason: 'The sink is still full.' },
      ...o,
    });
  it('only the approver, in their own name and with a short reason', async () => {
    await home(
      { approver: 'ravi' },
      { completion: { mode: 'any', doneBy: { dave: new Date(0) } } },
    );
    for (const pid of ['olga', 'asha', 'bob', 'dave']) await assertFails(back(pid));
    const at = ts;
    for (const sentBack of [
      { by: 'olga', at, reason: null },
      { by: 'ravi', at: new Date(0), reason: null },
      { by: 'ravi', at, reason: 'x'.repeat(501) },
      { by: 'ravi', at, reason: null, more: 1 },
    ])
      await assertFails(back('ravi', { sentBack }));
    await assertSucceeds(back('ravi'));
  });
});

describe('limits: 1,000 expressions and 100 tasks in one save', () => {
  const many = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
  const people = ['asha', 'dave', 'vera', ...many(47, 'on')];
  /** As full as a task gets, with 50 people on it and 100 above it. */
  const full = (o: Record<string, unknown> = {}) =>
    task({
      title: 'x'.repeat(500),
      description: 'n'.repeat(5000),
      priority: 'high',
      tagIds: many(50, 'tag'),
      assigneeIds: people,
      responsibleIds: people,
      parentId: 'big',
      ancestorIds: ['top', 'big'],
      checklist: many(200, 'c').map((id) => ({ id, text: 'Item', done: false })),
      fields: Object.fromEntries(many(10, 'f').map((f) => [f, 1])),
      dueAt: new Date(0),
      dueDate: '2026-12-31',
      startDate: '2026-12-30',
      recurrence: {
        freq: 'weekly',
        interval: 1,
        byWeekday: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        monthMode: 'day',
        ends: { type: 'after', count: 5 },
        basis: 'due',
        tz: 'Asia/Kolkata',
        anchor: { day: 28 },
        seriesId: 's',
        index: 0,
      },
      inheritedIds: [...many(50, 'big'), ...many(50, 'top')],
      sentBack: { by: 'ravi', at: new Date(0), reason: 'r'.repeat(500) },
      ...o,
    });
  const ids = many(100, 't');
  const fullHome = async (p: Record<string, unknown>, t: Record<string, unknown> = {}) => {
    await home(p);
    const above = { assigneeIds: many(50, 'big'), inheritedIds: many(50, 'top') };
    await seed({
      'projects/P/tasks/big': full({ parentId: 'top', ancestorIds: ['top'], ...above }),
    });
    for (const part of [ids.slice(0, 50), ids.slice(50)])
      await seed(Object.fromEntries(part.map((id) => [`projects/P/tasks/${id}`, full(t)])));
  };
  const all = (pid: string, o: Record<string, unknown>) => {
    const db = as(pid);
    const batch = writeBatch(db);
    for (const id of ids) batch.update(doc(db, `projects/P/tasks/${id}`), { ...stamp(pid), ...o });
    return batch.commit();
  };
  const done = (pid: string) => ({
    columnId: 'done',
    statusCategory: 'done',
    order: 'a1',
    bulkId: 'b1',
    [`completion.doneBy.${pid}`]: ts,
  });

  // Every level has to be read to find out there is no approver: the longest way to a yes.
  for (const pid of ['dave', 'vera', 'big0', 'asha', 'bob', 'olga'])
    it(`${pid} finishes 100 of the fullest tasks without an approver`, async () => {
      await fullHome({ ownerApprover: 'none' });
      await assertSucceeds(all(pid, done(pid)));
    }, 60_000);

  it('an approver finishes 100, and the Owner for one who can not', async () => {
    await fullHome({ approver: 'ravi' });
    await assertSucceeds(all('ravi', done('ravi')));
    await fullHome({ ownerApprover: 'vera' });
    await assertSucceeds(all('olga', done('olga')));
  }, 90_000);

  it('others say 100 are finished', async () => {
    await fullHome({ approver: 'ravi' });
    for (const pid of ['dave', 'vera', 'big0', 'bob'])
      await assertSucceeds(all(pid, { bulkId: 'b1', [`completion.doneBy.${pid}`]: ts }));
  }, 90_000);

  it('sends back and names an approver on 100', async () => {
    await fullHome({ approver: 'ravi' });
    await assertSucceeds(
      all('ravi', {
        'completion.doneBy': {},
        sentBack: { by: 'ravi', at: ts, reason: 'r'.repeat(500) },
      }),
    );
    await fullHome({});
    await assertSucceeds(all('bob', { approver: 'ravi', approverBy: 'bob' }));
  }, 90_000);

  it('creates the fullest task, also in Done, and a copy of it', async () => {
    const create = (pid: string, id: string, o: Record<string, unknown> = {}) => {
      const d: Record<string, unknown> = {
        ...full({ creatorId: pid, ...stamp(pid), createdAt: ts, ...o }),
      };
      delete d.sentBack;
      delete d.approver;
      return setDoc(doc(as(pid), `projects/P/tasks/${id}`), d);
    };
    const inDone = { columnId: 'done', statusCategory: 'done' };
    await fullHome({ ownerApprover: 'none' });
    const kinds: [string, string, Record<string, unknown>][] = [
      ['plain', 'bob', {}],
      ['in Done', 'bob', inDone],
      ['in Done, by the Owner', 'olga', inDone],
      // Never below another task (buildTaskCopy): with that too it would be over the limit.
      [
        'a copy',
        'bob',
        {
          copyOf: { projectId: 'P', taskId: 'big' },
          parentId: null,
          ancestorIds: [],
          inheritedIds: [],
        },
      ],
      ['from a template', 'bob', { origin: 'template', templateName: 'Trip' }],
      [
        'in Done, by an assignee of 50',
        'big0',
        { ...inDone, recurrence: null, fields: {}, assigneeIds: people },
      ],
    ];
    const refused: string[] = [];
    for (const [i, [kind, pid, o]] of kinds.entries())
      await create(pid, `n${i}`, o).catch(() => refused.push(kind));
    expect(refused).toEqual([]);
  }, 60_000);
});
