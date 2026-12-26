/** Relations to deleted tasks (KD-85), with the triggers running; then the one-time clean-up. */
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldValue } from 'firebase-admin/firestore';
import { relationDocId, type RelationType } from '@karyavali/shared';
import { cleanDeletedRelations } from '../../src/collab/deleted-relations-backfill';
import { cleanup, db, PROJECT_ID, waitFor } from './helpers';
import { addTasks, get, setProject, signUpAll, task, who, type Doc } from './job-helpers';

const P = 'rel';
const Q = 'relQ';
const path = (of: string, to: string, p = P, q = P) =>
  `projects/${p}/tasks/${of}/links/${relationDocId(q, to)}`;
const link = (type: RelationType, otherTaskId: string, otherProjectId = P): Doc => ({
  type,
  otherProjectId,
  otherTaskId,
  createdBy: who.alice.pid,
  createdAt: FieldValue.serverTimestamp(),
  deletedAt: null,
  updatedAt: FieldValue.serverTimestamp(),
  lastModifiedBy: who.alice.pid,
});
const setDeleted = (id: string, deleted: boolean, p = P) =>
  db.doc(`projects/${p}/tasks/${id}`).update({
    deletedAt: deleted ? FieldValue.serverTimestamp() : null,
    updatedAt: FieldValue.serverTimestamp(),
    lastModifiedBy: who.alice.pid,
  });
const isLive = async (at: string) => {
  const d = await get(at);
  return !!d && d.deletedAt === null;
};
const waitLive = (at: string, want: boolean) =>
  waitFor(async () => (await get(at)) && (await isLive(at)) === want, `${at} live: ${want}`);
const linkHistory = async (id: string) =>
  (await db.collection(`projects/${P}/tasks/${id}/audit`).get()).docs
    .map((d) => d.get('type') as string)
    .filter((t) => t.startsWith('link_'));
/** Long enough for the events of the last write. */
const quiet = () => new Promise((r) => setTimeout(r, 2500));

beforeAll(async () => {
  await signUpAll();
  await setProject(P, 'Relations', 'REL');
  await setProject(Q, 'Other', 'OTH');
}, 120_000);
afterAll(cleanup);

describe('relations to a deleted task', () => {
  it('go for every kind, with Blocked, and come back with a restore; History says nothing', async () => {
    await addTasks(P, ['gone', 'blocked', 'related']);
    await addTasks(Q, ['far']);
    await db.doc(path('blocked', 'gone')).set(link('blocked_by', 'gone'));
    await db.doc(path('related', 'gone')).set(link('relates_to', 'gone'));
    await db.doc(path('far', 'gone', Q, P)).set(link('blocks', 'gone'));
    const sides = [path('blocked', 'gone'), path('related', 'gone'), path('far', 'gone', Q, P)];
    const own = [path('gone', 'blocked'), path('gone', 'related'), path('gone', 'far', P, Q)];
    for (const p of own) await waitLive(p, true);
    const blockers = async () => (await task(P, 'blocked'))?.openBlockerCount;
    await waitFor(async () => (await blockers()) === 1, 'blocked');

    await setDeleted('gone', true);
    for (const p of sides) await waitLive(p, false);
    await waitFor(async () => (await blockers()) === 0, 'not blocked');
    await waitFor(
      async () => ((await task(P, 'blocked'))?.blockedByIds as string[]).length === 0,
      'blockedByIds',
    );
    await quiet();
    // The deleted task keeps them, and only there it says why.
    for (const p of own)
      expect(await get(p)).toMatchObject({ deletedAt: null, otherSideHidden: true });
    for (const p of sides) expect(await get(p)).not.toHaveProperty('otherSideHidden');

    await setDeleted('gone', false);
    for (const p of sides) await waitLive(p, true);
    await waitFor(async () => (await blockers()) === 1, 'blocked again');
    await quiet();
    for (const p of own) {
      expect(await isLive(p)).toBe(true);
      expect(await get(p)).not.toHaveProperty('otherSideHidden');
    }
    expect(await linkHistory('blocked')).toEqual(['link_added']);
    expect((await linkHistory('gone')).every((t) => t === 'link_added')).toBe(true);
  }, 120_000);

  it('a copy: the original shows nothing, and the pair of a task and its subtask comes back', async () => {
    await addTasks(P, ['orig']);
    await addTasks(P, ['copy'], { copyOf: { projectId: P, taskId: 'orig' } });
    await waitLive(path('orig', 'copy'), true);
    await setDeleted('copy', true);
    await waitLive(path('orig', 'copy'), false);

    // Both deleted in one go, as a task with its subtasks is.
    await addTasks(P, ['top']);
    await addTasks(P, ['sub'], { parentId: 'top', ancestorIds: ['top'] });
    await db.doc(path('top', 'sub')).set(link('relates_to', 'sub'));
    await waitLive(path('sub', 'top'), true);
    await setDeleted('top', true);
    await waitFor(async () => (await task(P, 'sub'))?.deletedAt != null, 'subtask deleted');
    await quiet();
    await setDeleted('top', false);
    await waitFor(async () => (await task(P, 'sub'))?.deletedAt === null, 'subtask restored');
    await quiet();
    for (const p of [path('top', 'sub'), path('sub', 'top')]) {
      expect(await isLive(p)).toBe(true);
      expect(await get(p)).not.toHaveProperty('otherSideHidden');
    }
  }, 120_000);

  it('a relation removed by a person stays removed; one made too late goes off', async () => {
    await addTasks(P, ['x', 'y', 'z']);
    await db.doc(path('x', 'y')).set(link('relates_to', 'y'));
    await waitLive(path('y', 'x'), true);
    await db.doc(path('x', 'y')).update({ deletedAt: FieldValue.serverTimestamp() });
    await waitLive(path('y', 'x'), false);
    await setDeleted('y', true);
    await quiet();
    await setDeleted('y', false);
    await quiet();
    expect(await isLive(path('x', 'y'))).toBe(false);

    await setDeleted('z', true);
    await quiet();
    await db.doc(path('x', 'z')).set(link('relates_to', 'z'));
    await waitLive(path('x', 'z'), false);
    await setDeleted('z', false);
    await waitLive(path('x', 'z'), true);
  }, 120_000);

  it('a task deleted for good takes its relations along', async () => {
    await addTasks(P, ['stay', 'purged']);
    await db.doc(path('stay', 'purged')).set(link('blocked_by', 'purged'));
    await waitFor(async () => (await task(P, 'stay'))?.openBlockerCount === 1, 'blocked');
    await db.doc(`projects/${P}/tasks/purged`).delete();
    await db.doc(path('purged', 'stay')).delete();
    await waitFor(async () => (await get(path('stay', 'purged'))) === null, 'gone');
    await waitFor(async () => (await task(P, 'stay'))?.openBlockerCount === 0, 'not blocked');
  }, 120_000);
});

describe('the one-time clean-up', () => {
  it('counts first, then puts right what older versions left, once', async () => {
    await addTasks(P, ['keeps', 'binned']);
    await db.doc(path('keeps', 'binned')).set(link('relates_to', 'binned'));
    await waitLive(path('binned', 'keeps'), true);
    await setDeleted('binned', true);
    await waitLive(path('keeps', 'binned'), false);
    await quiet();
    // As it was before KD-85: the task deleted, both sides live. Written with the task away for a
    // moment, so that the triggers leave it alone.
    const binned = db.doc(`projects/${P}/tasks/binned`);
    const data = (await binned.get()).data() as Doc;
    await binned.update({ movedTo: { projectId: 'nowhere', taskId: 'x' } });
    await db.doc(path('binned', 'keeps')).update({ otherSideHidden: FieldValue.delete() });
    await db.doc(path('keeps', 'binned')).update({ deletedAt: null });
    await db.doc(path('keeps', 'never')).set(link('relates_to', 'never'));
    await quiet();
    await binned.set({ ...data, movedTo: null });
    await quiet();
    expect(await isLive(path('keeps', 'binned'))).toBe(true);

    const lines: string[] = [];
    const dry = await cleanDeletedRelations(db, { write: false, log: (l) => lines.push(l) });
    expect(dry).toMatchObject({ todo: 1, orphans: 1, written: 0 });
    expect(lines).toHaveLength(2);
    const out = execFileSync(
      process.execPath,
      ['scripts/deleted-relations.mjs', '--project', PROJECT_ID],
      { encoding: 'utf8' },
    );
    expect(out).toMatch(/dry run/);
    expect(out).toMatch(/to switch 1 · with a task not there, to drop 1 · written 0/);
    expect(await isLive(path('keeps', 'binned'))).toBe(true);

    expect(await cleanDeletedRelations(db, { write: true })).toMatchObject({ written: 2 });
    expect(await isLive(path('keeps', 'binned'))).toBe(false);
    expect(await get(path('keeps', 'never'))).toBeNull();
    await quiet();
    expect(await cleanDeletedRelations(db, { write: true })).toMatchObject({
      todo: 0,
      orphans: 0,
      written: 0,
    });
    await setDeleted('binned', false);
    await waitLive(path('keeps', 'binned'), true);
  }, 120_000);
});
