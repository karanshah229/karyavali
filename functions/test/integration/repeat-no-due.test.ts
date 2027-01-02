/**
 * KD-86: repeating tasks have no due date. Finishing one, the job that makes the next, older apps, and
 * the job that removes the dates. In the project without triggers: events are delivered here, at a
 * time of our own.
 */
import { ANN, BOB, change, run, taskDoc, ts, type Doc, type Event } from './repeated-helpers';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import {
  buildRecurrence,
  dateOnlyInstantMs,
  defaultColumns,
  mirrorDocId,
  type RecurrenceRule,
} from '@karyavali/shared';
import { onTaskWrite } from '../../src/handlers/tasks';
import { makeDueRepeats, REPEAT_SETTINGS } from '../../src/tasks/recurrence';
import { removeRepeatDates, restoreRepeatDates } from '../../src/tasks/repeat-dates';
import { db } from './helpers';

const P = 'home';
const DAY = 86_400_000;
/** 9:00 in India, `n` days from today; events may not be older than an hour, so days go forward. */
const today = Math.floor((Date.now() + 5.5 * 3_600_000) / DAY);
const day = (n: number) => new Date((today + n) * DAY).toISOString().slice(0, 10);
const morning = (n: number) => Date.parse(`${day(n)}T09:00:00+05:30`);
const midnight = (n: number) => Date.parse(`${day(n)}T00:00:00+05:30`);

const ref = (id: string, project = P) => db.doc(`projects/${project}/tasks/${id}`);
const data = async (id: string, project = P): Promise<Doc> =>
  (await ref(id, project).get()).data() ?? {};
const rec = async (id: string) => (await data(id)).recurrence as Doc & { anchor: Doc };
const ids = async (project = P) =>
  (await db.collection(`projects/${project}/tasks`).get()).docs.map((d) => d.id).sort();
const history = async (id: string) =>
  (await ref(id).collection('audit').orderBy('at').get()).docs.map(
    (d) => d.data() as { type: string; field: string | null; meta: Doc | null },
  );
const waitsUntil = async (id: string) =>
  ((await data(id)).nextRepeatAt as Timestamp | null | undefined)?.toMillis() ?? null;

const deliver = (e: Event) =>
  run(onTaskWrite, e, { projectId: e.path.split('/')[1], taskId: e.path.split('/')[3] });

/** A write at a time, and every event that comes of it on that task. */
async function write(id: string, w: Doc | null, atMs = Date.now(), project = P): Promise<Event> {
  const time = new Date(atMs).toISOString();
  const first = { ...(await change(`projects/${project}/tasks/${id}`, w)), time };
  let e: Event = first;
  for (let i = 0; i < 10; i++) {
    await deliver(e);
    const now = await ref(id, project).get();
    if (!now.exists || now.updateTime?.isEqual(e.after.updateTime as Timestamp)) return first;
    e = { ...e, id: `${first.id}-${i}`, before: e.after, after: now };
  }
  throw new Error('The events of one write do not end');
}
const finish = (id: string, atMs = Date.now()) =>
  write(id, { columnId: 'done', statusCategory: 'done' }, atMs);
const reopen = (id: string, atMs = Date.now()) =>
  write(id, { columnId: 'todo', statusCategory: 'open' }, atMs);
/** The events of a next task that the job made. */
const arrives = async (id: string) =>
  deliver({
    id: `new-${id}`,
    path: ref(id).path,
    before: await ref('nothing').get(),
    after: await ref(id).get(),
  });

function repeat(id: string, rule: Partial<RecurrenceRule> = {}, on: string | null = day(0)) {
  const due = {
    dueAtMs: dateOnlyInstantMs(on ?? day(0)),
    dueHasTime: false,
    dueDate: on ?? day(0),
  };
  return buildRecurrence({
    rule: {
      freq: 'daily',
      interval: 1,
      byWeekday: [],
      monthMode: 'day',
      ends: { type: 'never', on: null, count: null },
      basis: 'due',
      tz: 'Asia/Kolkata',
      ...rule,
    },
    due,
    seriesId: id,
    withoutDue: on !== null,
  });
}
const dueOn = (n: number) => ({
  dueAt: Timestamp.fromMillis(dateOnlyInstantMs(day(n))),
  dueHasTime: false,
  dueDate: day(n),
});

const project = {
  name: 'Home',
  key: 'HOME',
  nextNumber: 1,
  ownerId: ANN,
  memberIds: [ANN, BOB],
  columns: defaultColumns().map((c) => ({
    ...c,
    id: c.category === 'open' ? 'todo' : c.category === 'done' ? 'done' : 'doing',
  })),
  tags: {},
  archived: false,
};

beforeEach(async () => {
  for (const c of ['projects', '_settings', '_pushLog']) await db.recursiveDelete(db.collection(c));
  for (const pid of [ANN, BOB]) {
    await db.recursiveDelete(db.collection(`people/${pid}/inbox`));
    await db.doc(`people/${pid}`).set({ state: 'active' });
  }
  await db.doc(`projects/${P}`).set(project);
  for (const pid of [ANN, BOB])
    await db
      .doc(`projects/${P}/members/${pid}`)
      .set({ role: pid === ANN ? 'owner' : 'member', state: 'active' });
});

describe('finishing a repeating task without a due date', () => {
  it('brings the next one on its day, once', async () => {
    await write(
      't',
      taskDoc({
        title: 'Water the plants',
        assigneeIds: [BOB],
        checklist: [{ id: 'k', text: 'Balcony', done: true }],
        startAt: Timestamp.fromMillis(dateOnlyInstantMs(day(0))),
        startHasTime: false,
        startDate: day(0),
        recurrence: repeat('t'),
      }),
    );
    await write('sub', taskDoc({ title: 'Fill the can', parentId: 't', ...dueOn(0) }));
    await write('subdone', taskDoc({ parentId: 't', columnId: 'done', statusCategory: 'done' }));
    expect((await data('t')).recurrence).not.toBeNull();
    await finish('t');
    expect(await waitsUntil('t')).toBe(midnight(1));
    expect(await ids()).toEqual(['sub', 'subdone', 't']);

    // Too early; then twice at the same time, and again.
    expect(await makeDueRepeats(db, midnight(1) - 1)).toEqual({ due: 0, made: 0 });
    await Promise.all([makeDueRepeats(db, midnight(1)), makeDueRepeats(db, midnight(1))]);
    expect(await makeDueRepeats(db, midnight(1))).toEqual({ due: 0, made: 0 });

    const made = await ids();
    expect(made).toHaveLength(5);
    const next = await data('t_r1');
    expect(next).toMatchObject({
      title: 'Water the plants',
      statusCategory: 'open',
      assigneeIds: [BOB],
      checklist: [{ id: 'k', text: 'Balcony', done: false }],
      dueAt: null,
      dueHasTime: false,
      dueDate: null,
      startDate: day(1),
      serverOrigin: 'recurrence',
      recurrence: { index: 1, previousTaskId: 't', nextTaskId: null, anchor: { on: day(1) } },
    });
    const sub = made.find((id) => id.startsWith('t_r1_s')) as string;
    expect(await data(sub)).toMatchObject({ title: 'Fill the can', parentId: 't_r1', dueAt: null });
    expect(await data('t')).toMatchObject({
      nextRepeatAt: null,
      nextRepeatFrom: null,
      recurrence: { nextTaskId: 't_r1' },
    });
    const spawned = (await history('t')).filter((h) => h.type === 'recurrence_spawned');
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.meta).toMatchObject({ nextTaskId: 't_r1', dueAtMs: null, dueDate: null });
    await arrives('t_r1');
    expect((await history('t_r1')).map((h) => h.type)).toEqual(['created_from_recurrence']);
    const inbox = (await db.collection(`people/${BOB}/inbox`).get()).docs;
    expect(inbox.filter((d) => d.get('taskId') === 't_r1')).toEqual([]);

    // It stays when nobody finishes it: no second one. Finished late, the missed days are skipped.
    expect(await makeDueRepeats(db, midnight(3))).toEqual({ due: 0, made: 0 });
    await finish('t_r1', morning(3));
    expect(await waitsUntil('t_r1')).toBe(midnight(4));
    // The first one again: nothing new.
    await reopen('t');
    await finish('t');
    expect(await waitsUntil('t')).toBeNull();
    expect(await ids()).toHaveLength(5);
  });

  it('reopened, deleted or stopped before that day: no next one; finished again: one', async () => {
    await write('t', taskDoc({ recurrence: repeat('t') }));
    await finish('t');
    await reopen('t');
    expect(await waitsUntil('t')).toBeNull();
    expect(await makeDueRepeats(db, midnight(2))).toEqual({ due: 0, made: 0 });
    await finish('t', morning(1));
    expect(await waitsUntil('t')).toBe(midnight(2));

    await write('t', { deletedAt: ts() });
    expect(await waitsUntil('t')).toBeNull();
    await write('t', { deletedAt: null }, morning(2));
    expect(await waitsUntil('t')).toBe(midnight(3));

    await write('t', { recurrence: null });
    expect(await waitsUntil('t')).toBeNull();
    expect(await ids()).toEqual(['t']);
  });

  it('the job checks again: a reopening whose event has not come yet', async () => {
    await write('t', taskDoc({ recurrence: repeat('t') }));
    await finish('t');
    await ref('t').update({ columnId: 'todo', statusCategory: 'open' });
    expect(await makeDueRepeats(db, midnight(1))).toEqual({ due: 1, made: 0 });
    expect(await ids()).toEqual(['t']);
    expect(await waitsUntil('t')).toBeNull();
  });

  it('a run that stopped halfway is finished by the next one', async () => {
    await write('t', taskDoc({ recurrence: repeat('t') }));
    await finish('t');
    const waiting = await waitsUntil('t');
    await makeDueRepeats(db, midnight(1));
    const [entry] = (await ref('t').collection('audit').get()).docs.filter(
      (d) => d.get('type') === 'recurrence_spawned',
    );
    await entry?.ref.delete();
    await ref('t').update({ nextRepeatAt: Timestamp.fromMillis(waiting as number) });
    expect(await makeDueRepeats(db, midnight(1))).toEqual({ due: 1, made: 0 });
    expect((await entry?.ref.get())?.exists).toBe(true);
    expect(await waitsUntil('t')).toBeNull();
    expect(await ids()).toEqual(['t', 't_r1']);
  });

  it('the event of finishing twice, and late', async () => {
    await write('t', taskDoc({ recurrence: repeat('t') }));
    const e = await finish('t');
    await deliver(e);
    expect(await waitsUntil('t')).toBe(midnight(1));
    await makeDueRepeats(db, midnight(1));
    await deliver(e);
    expect(await waitsUntil('t')).toBeNull();
    expect(await ids()).toEqual(['t', 't_r1']);
  });

  it('an archived project waits for the next day on the schedule', async () => {
    await write('t', taskDoc({ recurrence: repeat('t', { interval: 2 }) }));
    await finish('t');
    await db.doc(`projects/${P}`).update({ archived: true });
    expect(await makeDueRepeats(db, morning(3))).toEqual({ due: 1, made: 0 });
    expect(await waitsUntil('t')).toBe(midnight(4));
    await db.doc(`projects/${P}`).update({ archived: false });
    expect(await makeDueRepeats(db, midnight(4))).toEqual({ due: 1, made: 1 });
    expect((await rec('t_r1')).anchor.on).toBe(day(4));
  });

  it('an archived task goes on repeating', async () => {
    await write('t', taskDoc({ recurrence: repeat('t') }));
    await finish('t');
    await write('t', { archived: true });
    expect(await makeDueRepeats(db, midnight(1))).toEqual({ due: 1, made: 1 });
    expect((await data('t_r1')).archived).toBe(false);
  });

  it('both ends say "This was the last one", once', async () => {
    for (const [id, ends] of [
      ['count', { type: 'after', on: null, count: 1 }],
      ['date', { type: 'on', on: day(0), count: null }],
    ] as const) {
      await write(id, taskDoc({ recurrence: repeat(id, { ends }) }));
      const e = await finish(id);
      await deliver(e);
      expect(await rec(id)).toMatchObject({ lastOne: true });
      expect(await waitsUntil(id)).toBeNull();
      const last = (await history(id)).filter((h) => h.type === 'recurrence_spawned');
      expect(last.map((h) => h.meta)).toEqual([{ last: true }]);
    }
  });

  it('a Linked task shows the finished one until the next one appears', async () => {
    await db.doc('projects/work').set({ ...project, name: 'Work', key: 'WORK' });
    await db.doc(`projects/work/members/${ANN}`).set({ role: 'owner', state: 'active' });
    await write('t', taskDoc({ recurrence: repeat('t') }));
    const m = mirrorDocId(P, 't');
    await db.doc(`projects/work/tasks/${m}`).set({
      ...taskDoc({ title: 'Water the plants' }),
      kind: 'mirror',
      source: { projectId: P, taskId: 't' },
      linkState: 'live',
      snapshot: {},
    });
    await ref('t').update({ mirrorCount: 1, mirrorTotal: 1 });
    await finish('t');
    expect((await data(m, 'work')).source).toMatchObject({ taskId: 't' });
    await makeDueRepeats(db, midnight(1));
    expect((await data(m, 'work')).source).toMatchObject({ taskId: 't_r1' });
  });
});

describe('a repeat with a due date', () => {
  /** What apps up to 0.7.0 do for "Every day" on a task without a due date. */
  async function olderAppRepeats(id: string) {
    await write(id, dueOn(0));
    await write(id, { recurrence: repeat(id, {}, null) });
  }

  it('works as before until the dates are removed', async () => {
    await write('t', taskDoc());
    await olderAppRepeats('t');
    expect(await data('t')).toMatchObject({ dueDate: day(0), recurrence: { seriesId: 't' } });
    await finish('t');
    expect((await data('t_r1')).dueDate).toBe(day(1));
    expect(await waitsUntil('t')).toBeNull();
    expect(await makeDueRepeats(db, midnight(5))).toEqual({ due: 0, made: 0 });
  });

  it('afterwards loses the date, keeps the repeat and gets one next task', async () => {
    await db.doc(REPEAT_SETTINGS).set({ noDueDate: true });
    await write('t', taskDoc());
    await olderAppRepeats('t');
    expect(await data('t')).toMatchObject({
      dueAt: null,
      dueDate: null,
      recurrence: { seriesId: 't', anchor: { on: day(0) } },
    });
    expect((await history('t')).map((h) => h.field ?? h.type)).toEqual([
      'task_created',
      'dueAt',
      'recurrence',
      'dueAt',
    ]);
    // Finished offline by a phone that still has the date: both in one write.
    await write('t', { ...dueOn(0), columnId: 'done', statusCategory: 'done' });
    expect(await data('t')).toMatchObject({ dueAt: null });
    expect(await waitsUntil('t')).toBe(midnight(1));
    expect(await ids()).toEqual(['t']);
    await makeDueRepeats(db, midnight(1));
    expect(await ids()).toEqual(['t', 't_r1']);
    // That app writes the repeat back as if there were no next one yet.
    await write('t', { recurrence: repeat('t', { interval: 2 }, null) });
    await makeDueRepeats(db, midnight(9));
    expect(await ids()).toEqual(['t', 't_r1']);
    expect(await rec('t')).toMatchObject({ nextTaskId: 't_r1' });
  });

  it('"No date" in an older app stops the repeat, as it says', async () => {
    await write('t', taskDoc({ ...dueOn(0), recurrence: repeat('t', {}, null) }));
    await write('t', { dueAt: null, dueDate: null, recurrence: null });
    expect((await data('t')).recurrence).toBeNull();
    expect((await history('t')).some((h) => h.type === 'recurrence_stopped')).toBe(true);
  });
});

describe('events in the wrong order', () => {
  /** What an event finds: the task as it is when it comes. */
  const on = async () => (await rec('t')).anchor.on ?? null;
  const everyTwo = () => repeat('t', { interval: 2 }, null);

  it('a due date taken off: the clean-up of the server comes first', async () => {
    await write('t', taskDoc({ ...dueOn(3), recurrence: everyTwo() }));
    const removal = await change(`projects/${P}/tasks/t`, { dueAt: null, dueHasTime: false });
    // What handling the removal writes before it gets to the schedule day.
    const clearing = await change(`projects/${P}/tasks/t`, { dueDate: null });
    await deliver(clearing);
    expect(await on()).toBeNull();
    await deliver(removal);
    expect(await on()).toBe(day(3));
    await deliver(clearing);
    await deliver(removal);
    expect(await on()).toBe(day(3));
  });

  it('and finished right away: the next one still comes on its day', async () => {
    await write('t', taskDoc({ ...dueOn(3), recurrence: everyTwo() }));
    const removal = await change(`projects/${P}/tasks/t`, {
      dueAt: null,
      dueHasTime: false,
      dueDate: null,
    });
    const finishing = await change(`projects/${P}/tasks/t`, {
      columnId: 'done',
      statusCategory: 'done',
    });
    await deliver(finishing);
    await deliver(removal);
    expect(await on()).toBe(day(3));
    expect(await waitsUntil('t')).toBe(midnight(5));
    await makeDueRepeats(db, midnight(5));
    expect((await rec('t_r1')).anchor.on).toBe(day(5));
  });

  it('a repeat set together with a due date that is then taken off: both come late', async () => {
    // Only then does the event of a repeat with a due date touch the task.
    await db.doc(REPEAT_SETTINGS).set({ noDueDate: true });
    const made = await change(
      `projects/${P}/tasks/t`,
      taskDoc({ ...dueOn(3), recurrence: everyTwo() }),
    );
    const removal = await change(`projects/${P}/tasks/t`, {
      dueAt: null,
      dueHasTime: false,
      dueDate: null,
    });
    await deliver(made);
    expect(await on()).toBeNull();
    await deliver(removal);
    expect(await on()).toBe(day(3));
  });

  it('a repeat on a task that never had a due date: a later change comes first', async () => {
    await write('t', taskDoc());
    const set = await change(`projects/${P}/tasks/t`, { recurrence: everyTwo() });
    const title = await change(`projects/${P}/tasks/t`, { title: 'New' });
    await deliver(title);
    await deliver(set);
    expect(await on()).toBe(day(0));
  });
});

describe('removing the dates of repeating tasks', () => {
  const quiet = async () => ({
    history: (await db.collectionGroup('audit').get()).size,
    inbox: (await db.collectionGroup('inbox').get()).size,
    pushes: (await db.collection('_pushLog').get()).size,
  });

  async function seed() {
    const timed = {
      dueAt: Timestamp.fromMillis(Date.parse(`${day(2)}T18:15:00+05:30`)),
      dueHasTime: true,
      dueDate: null,
    };
    const tasks: Record<string, Doc> = {
      friday: { ...dueOn(-2), recurrence: repeat('friday', { interval: 7 }, null) },
      timed: { ...timed, recurrence: repeat('timed', {}, null) },
      shelved: { ...dueOn(1), archived: true, recurrence: repeat('shelved', {}, null) },
      undated: { recurrence: repeat('undated') },
      plain: dueOn(0),
      over: {
        ...dueOn(-3),
        columnId: 'done',
        statusCategory: 'done',
        recurrence: { ...repeat('over', {}, null), nextTaskId: 'over_r1' },
      },
      stuck: {
        ...dueOn(-3),
        columnId: 'done',
        statusCategory: 'done',
        recurrence: repeat('stuck', {}, null),
      },
    };
    for (const [id, o] of Object.entries(tasks))
      await write(id, taskDoc({ title: `Secret ${id}`, ...o }));
    return Object.fromEntries(
      await Promise.all(Object.keys(tasks).map(async (id) => [id, await data(id)])),
    ) as Record<string, Doc>;
  }
  /** The event of what the job wrote. */
  async function events(before: Record<string, Doc>, atMs = Date.now()) {
    for (const [id, old] of Object.entries(before)) {
      const after = await ref(id).get();
      const b = { data: () => old, exists: true } as never;
      await deliver({ id: `job-${id}-${atMs}`, path: ref(id).path, before: b, after });
    }
  }

  it('counts, removes, is quiet, runs twice, and can be undone', async () => {
    const old = await seed();
    const before = await quiet();
    const counts = { repeating: 6, spent: 1, finished: 1, noDate: 1, unreadable: 0, todo: 3 };
    expect(await removeRepeatDates(db, Date.now(), { write: false })).toEqual({
      ...counts,
      written: 0,
    });
    expect((await db.doc(REPEAT_SETTINGS).get()).exists).toBe(false);
    expect(await data('friday')).toEqual(old.friday);

    const script = (...args: string[]) =>
      execFileSync(
        process.execPath,
        ['scripts/repeat-dates.mjs', '--project', 'demo-repeated-events', ...args],
        {
          cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
          encoding: 'utf8',
        },
      );
    const out = script('--write');
    expect(out).toContain('to remove 3 · written 3');
    expect(out).not.toMatch(/Secret|friday|ann|home/);
    for (const [id, n] of [
      ['friday', -2],
      ['timed', 2],
      ['shelved', 1],
    ] as const) {
      expect(await data(id)).toMatchObject({
        dueAt: null,
        dueHasTime: false,
        dueDate: null,
        recurrence: { nextTaskId: null, anchor: { on: day(n) } },
        dueBeforeRepeat: { dueAt: old[id]?.dueAt, dueHasTime: id === 'timed', on: null },
        updatedAt: old[id]?.updatedAt,
        lastModifiedBy: ANN,
      });
    }
    for (const id of ['undated', 'plain', 'over', 'stuck']) expect(await data(id)).toEqual(old[id]);

    await events(old);
    expect(await quiet()).toEqual(before);
    for (const id of ['over', 'stuck']) expect(await data(id)).toEqual(old[id]);
    expect(await removeRepeatDates(db, Date.now(), { write: true })).toEqual({
      ...counts,
      noDate: 4,
      todo: 0,
      written: 0,
    });

    // Still every seven days from the day it was due.
    await finish('friday');
    expect(await waitsUntil('friday')).toBe(midnight(5));

    expect(await restoreRepeatDates(db, Date.now(), { write: false })).toEqual({
      saved: 3,
      todo: 2,
      left: 1,
      written: 0,
    });
    const removed = { timed: await data('timed'), shelved: await data('shelved') };
    const quietNow = await quiet();
    expect(script('--undo', '--write')).toMatch(
      /old dates kept 3 · to put back 2 · .* 1 · written 2/,
    );
    await events(removed);
    expect(await quiet()).toEqual(quietNow);
    for (const id of ['timed', 'shelved']) {
      const { serverWrite, ...now } = await data(id);
      expect(serverWrite).toMatchObject({ reason: 'repeat_dates_restored' });
      expect(now).toEqual(old[id]);
    }
    // With its date back it works as before: the next one at once.
    await finish('timed');
    expect((await data('timed_r1')).dueAt).toBeInstanceOf(Timestamp);
    // And the one that was finished meanwhile still gets its next.
    await makeDueRepeats(db, midnight(5));
    expect((await rec('friday_r1')).anchor.on).toBe(day(5));
    expect(await restoreRepeatDates(db, Date.now(), { write: true })).toMatchObject({ written: 0 });
  });
});
