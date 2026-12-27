/**
 * KD-91: a task that needs a photo is finished with a new picture of one's own. Who can go without,
 * who switches it, wrong, old, deleted or someone else's pictures, and room under the limits.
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
const photo = (pid: string, id: string, o: Record<string, unknown> = {}) => ({
  uploaderId: pid,
  name: 'photo.jpg',
  mime: 'image/jpeg',
  size: 1234,
  storagePath: `attachments/P/T/${id}/file`,
  thumbPath: `attachments/P/T/${id}/thumb`,
  width: 100,
  height: 100,
  commentId: null,
  createdAt: ts,
  deletedAt: null,
  ...stamp(pid),
  ...o,
});
/** The photo and the part, in one save. */
const send = (
  pid: string,
  o: {
    id?: string;
    photo?: Record<string, unknown> | null;
    patch?: Record<string, unknown>;
  } = {},
) => {
  const db = as(pid);
  const id = o.id ?? `ph-${pid}`;
  const batch = writeBatch(db);
  if (o.photo !== null)
    batch.set(doc(db, `projects/P/tasks/T/attachments/${id}`), photo(pid, id, o.photo));
  batch.update(doc(db, 'projects/P/tasks/T'), {
    ...stamp(pid),
    ...(o.patch ?? { [`completion.photos.${pid}`]: id }),
  });
  return batch.commit();
};
const needs = { needsPhoto: true };
const done = (pid: string) => ({
  columnId: 'done',
  statusCategory: 'done',
  order: 'a1',
  [`completion.doneBy.${pid}`]: ts,
});
const part = (pid: string) => ({ [`completion.doneBy.${pid}`]: ts });
const EVERYONE = ['olga', 'asha', 'bob', 'ravi', 'dave', 'vera'];

describe('finishing with a photo', () => {
  it('whoever may finish the task adds one, also from outside the project', async () => {
    await home({}, { ...needs, assigneeIds: ['asha', 'dave', 'vera'] });
    for (const pid of EVERYONE) await assertSucceeds(send(pid));
  });

  it('from below an assigned task too, but not a Viewer who is not assigned', async () => {
    await home({}, { ...needs, inheritedIds: ['lena'] });
    await assertSucceeds(send('lena'));
    for (const pid of ['vera', 'mallory']) await assertFails(send(pid));
  });

  it('works while no photo is needed any more: the switch may have changed offline', async () => {
    await home();
    await assertSucceeds(send('dave'));
  });

  it('only with a new picture of their own', async () => {
    await home({}, needs);
    await seed({
      'projects/P/tasks/T/attachments/old': photo('dave', 'old', { createdAt: new Date(0) }),
      'projects/P/tasks/T/attachments/theirs': photo('asha', 'theirs'),
      'projects/P/tasks/T/attachments/gone': photo('dave', 'gone', { deletedAt: new Date(0) }),
    });
    for (const pid of ['dave', 'ravi']) {
      const photos = (id: unknown) => ({ [`completion.photos.${pid}`]: id });
      for (const id of ['old', 'theirs', 'gone', 'nowhere', 7, null, ''])
        await assertFails(change(pid, photos(id)));
      // A file is no picture; deleted in the same save; someone else's part.
      await assertFails(send(pid, { photo: { mime: 'application/pdf', thumbPath: null } }));
      await assertFails(send(pid, { photo: { deletedAt: ts } }));
      await assertFails(send(pid, { photo: { uploaderId: 'asha' } }));
      await assertFails(send(pid, { patch: { 'completion.photos.asha': `ph-${pid}` } }));
      await assertFails(
        send(pid, {
          patch: { 'completion.photos': { [pid]: `ph-${pid}`, asha: `ph-${pid}` } },
        }),
      );
    }
    // The picture belongs to this task.
    await seed({ 'projects/P/tasks/U': task(needs) });
    await assertFails(
      change('dave', { 'completion.photos.dave': 'ph-dave' }, 'U').then(() => send('dave')),
    );
  });

  it('an assignee attaches only with a comment or as the photo that finishes their part', async () => {
    await home({}, needs);
    const alone = (pid: string, id: string) =>
      setDoc(doc(as(pid), `projects/P/tasks/T/attachments/${id}`), photo(pid, id));
    await assertFails(alone('dave', 'x1'));
    await assertFails(send('dave', { patch: { title: 'Other' } }));
    await assertSucceeds(send('dave', { id: 'x2' }));
    await assertFails(alone('dave', 'x3'));
    // A new one takes its place, for example after a failed upload.
    await assertSucceeds(send('dave', { id: 'x4' }));
  });

  it('no doneBy, and no Done, along with the photo', async () => {
    await home({}, needs);
    for (const pid of ['dave', 'ravi', 'asha'])
      for (const more of [part(pid), done(pid)])
        await assertFails(
          send(pid, { patch: { [`completion.photos.${pid}`]: `ph-${pid}`, ...more } }),
        );
  });
});

describe('the uploaded photo', () => {
  const uploaded = (pid: string, o: Record<string, unknown> = {}) =>
    updateDoc(doc(as(pid), 'projects/P/tasks/T/attachments/ph-dave'), {
      ...stamp(pid),
      uploadedAt: ts,
      ...o,
    });
  it('is reported once, by who took it, at the time it is', async () => {
    await home({}, needs);
    await assertFails(send('dave', { photo: { uploadedAt: ts } }));
    await assertSucceeds(send('dave'));
    for (const pid of ['asha', 'olga', 'mallory']) await assertFails(uploaded(pid));
    await assertFails(uploaded('dave', { uploadedAt: new Date(0) }));
    await assertFails(uploaded('dave', { name: 'other.jpg' }));
    await assertSucceeds(uploaded('dave'));
    await assertFails(uploaded('dave'));
  });
});

describe('finishing without a photo', () => {
  const only = async (who: string[], p: Record<string, unknown>, t: Record<string, unknown>) => {
    for (const pid of EVERYONE)
      for (const patch of [done(pid), part(pid)]) {
        await home(p, { ...needs, ...t });
        const save = change(pid, patch);
        await (who.includes(pid) ? assertSucceeds(save) : assertFails(save)).catch((e: unknown) => {
          throw new Error(`${pid} ${Object.keys(patch).join()}: ${String(e)}`);
        });
      }
  };
  it(
    'without an approver: the Owner, and the creator',
    () => only(['olga', 'bob'], {}, {}),
    30_000,
  );
  it('not a creator who is assigned', () => only(['olga'], {}, { assigneeIds: ['bob'] }), 30_000);
  it('nor one assigned above it', () => only(['olga'], {}, { inheritedIds: ['bob'] }), 30_000);

  it('with an approver: only they', async () => {
    for (const [p, t, who] of [
      [{ approver: 'ravi' }, {}, 'ravi'],
      [{ ownerApprover: 'ravi' }, {}, 'ravi'],
      [{}, { approver: 'ravi' }, 'ravi'],
      // The Owner for one who can't.
      [{ approver: 'vera' }, {}, 'olga'],
    ] as const)
      for (const pid of EVERYONE) {
        await home(p, { ...needs, ...t });
        await (pid === who ? assertSucceeds : assertFails)(change(pid, done(pid)));
      }
  }, 60_000);

  it('nobody switches it off, or takes themselves off, and finishes in one save', async () => {
    await home({}, { ...needs, creatorId: 'asha' });
    await assertFails(change('asha', { needsPhoto: false, ...done('asha') }));
    await assertFails(
      change('asha', { assigneeIds: ['dave'], responsibleIds: ['dave'], ...done('asha') }),
    );
    await assertFails(change('ravi', { completion: { mode: 'any', doneBy: { ravi: ts } } }));
  });

  it('other changes, reopening and taking a part back stay as they are', async () => {
    const finished = {
      mode: 'any',
      doneBy: { dave: new Date(0) },
      photos: { dave: 'x', asha: 'y' },
    };
    for (const pid of ['dave', 'asha', 'ravi']) {
      await home({}, { ...needs, completion: finished });
      await assertSucceeds(change(pid, { title: 'Clean the sink' }));
    }
    await assertSucceeds(
      change('dave', { 'completion.doneBy': {}, 'completion.photos': { asha: 'y' } }),
    );
    await assertFails(change('dave', { 'completion.photos': {} }));
    await assertSucceeds(change('ravi', { 'completion.doneBy': {}, 'completion.photos': {} }));
    await home({}, { ...needs, completion: finished, columnId: 'done', statusCategory: 'done' });
    await assertSucceeds(
      change('ravi', {
        columnId: 'todo',
        statusCategory: 'open',
        'completion.doneBy': {},
        'completion.photos': {},
      }),
    );
  });
});

describe('the switch', () => {
  const set = (pid: string, needsPhoto: unknown) => change(pid, { needsPhoto });
  it('is for the Owner and the creator', async () => {
    await home();
    for (const pid of ['asha', 'ravi', 'dave', 'vera']) await assertFails(set(pid, true));
    for (const v of ['yes', 1, null]) await assertFails(set('olga', v));
    for (const pid of ['olga', 'bob']) {
      await assertSucceeds(set(pid, true));
      for (const other of ['asha', 'ravi', 'dave', 'vera']) await assertFails(set(other, false));
      await assertSucceeds(set(pid, false));
    }
  });
  it('a creator who is assigned can only turn it on', async () => {
    for (const t of [{ assigneeIds: ['bob'] }, { inheritedIds: ['bob'] }]) {
      await home({}, t);
      await assertSucceeds(set('bob', true));
      await assertFails(set('bob', false));
    }
  });
  it('comes with a new task, which is then not done', async () => {
    await home();
    const create = (pid: string, id: string, o: Record<string, unknown>) =>
      setDoc(doc(as(pid), `projects/P/tasks/${id}`), {
        ...task({ creatorId: pid, createdAt: ts, ...stamp(pid) }),
        ...o,
      });
    await assertSucceeds(create('bob', 'n1', needs));
    await assertFails(create('bob', 'n2', { ...needs, columnId: 'done', statusCategory: 'done' }));
    await assertFails(create('bob', 'n3', { needsPhoto: 'yes' }));
    // Nobody says for someone else that a photo is on its way.
    for (const photos of [{ ravi: 'x' }, { bob: 'x' }, {}])
      await assertFails(create('bob', 'n4', { completion: { mode: 'any', doneBy: {}, photos } }));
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
    await home(p, full(t));
    await seed({
      'projects/P/tasks/big': full({
        parentId: 'top',
        ancestorIds: ['top'],
        assigneeIds: many(50, 'big'),
        inheritedIds: many(50, 'top'),
      }),
    });
    for (const some of [ids.slice(0, 50), ids.slice(50)])
      await seed(Object.fromEntries(some.map((id) => [`projects/P/tasks/${id}`, full(t)])));
  };
  const all = (pid: string, o: Record<string, unknown>) => {
    const db = as(pid);
    const batch = writeBatch(db);
    for (const id of ids) batch.update(doc(db, `projects/P/tasks/${id}`), { ...stamp(pid), ...o });
    return batch.commit();
  };

  for (const pid of ['dave', 'vera', 'big0', 'asha', 'bob', 'olga'])
    it(`${pid} finishes the fullest task with a photo`, async () => {
      await fullHome({ ownerApprover: 'none' }, needs);
      await assertSucceeds(send(pid));
    }, 60_000);

  it('the approver, the Owner and the creator finish 100 without one', async () => {
    await fullHome({ approver: 'ravi' }, needs);
    await assertSucceeds(all('ravi', { ...done('ravi'), bulkId: 'b1' }));
    for (const pid of ['olga', 'bob']) {
      await fullHome({ ownerApprover: 'none' }, needs);
      await assertSucceeds(all(pid, { ...done(pid), bulkId: 'b1' }));
    }
  }, 120_000);

  it('switches it on 100, and creates the fullest ones with it', async () => {
    await fullHome({});
    await assertSucceeds(all('bob', needs));
    const refused: string[] = [];
    const kinds: [string, Record<string, unknown>][] = [
      ['plain', {}],
      [
        'a copy',
        {
          copyOf: { projectId: 'P', taskId: 'big' },
          parentId: null,
          ancestorIds: [],
          inheritedIds: [],
        },
      ],
      ['from a template', { origin: 'template', templateName: 'Trip' }],
    ];
    for (const [i, [kind, o]] of kinds.entries()) {
      const d: Record<string, unknown> = {
        ...full({ ...needs, creatorId: 'bob', ...stamp('bob'), createdAt: ts, ...o }),
      };
      delete d.sentBack;
      await setDoc(doc(as('bob'), `projects/P/tasks/n${i}`), d).catch(() => refused.push(kind));
    }
    expect(refused).toEqual([]);
  }, 90_000);
});
