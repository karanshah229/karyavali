/**
 * KD-41 rules: a project's Default assignee. Only the Owner sets it; it is none, 'creator'
 * (whoever creates the task) or one of the project's people (pending ones too). A stale value
 * (the person left before the Function cleared it) doesn't block other settings.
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
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  buildNewProject,
  defaultColumns,
  replaceServerTime,
  updateProjectSettings,
} from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;
const ts = serverTimestamp();
const settings = (actor: string, changes: Parameters<typeof updateProjectSettings>[1]) =>
  replaceServerTime(updateProjectSettings(actor, changes), ts);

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

// P: alice owner, bob member, vera viewer, dan pending (not on Karyavali yet).
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'projects/P'), {
      name: 'Home',
      description: null,
      key: 'HOME',
      nextNumber: 3,
      ownerId: 'alice',
      memberIds: ['alice', 'bob', 'dan', 'vera'],
      columns: defaultColumns(),
      tags: {},
      defaultCompletionMode: 'any',
      archived: false,
      lastModifiedBy: 'alice',
    });
    const m = (role: string, state = 'active') => ({
      role,
      state,
      addedBy: 'alice',
      via: 'invite',
    });
    await setDoc(doc(db, 'projects/P/members/alice'), m('owner'));
    await setDoc(doc(db, 'projects/P/members/bob'), m('member'));
    await setDoc(doc(db, 'projects/P/members/vera'), m('viewer'));
    await setDoc(doc(db, 'projects/P/members/dan'), m('member', 'pending'));
  });
});

describe('KD-41 default assignee', () => {
  it('the Owner sets none, whoever creates the task, or one of the people', async () => {
    const db = as('alice');
    for (const value of ['bob', 'dan', 'vera', 'alice', 'creator', null])
      await assertSucceeds(
        updateDoc(doc(db, 'projects/P'), settings('alice', { defaultAssignee: value })),
      );
  });

  it('someone who is not one of the project people is refused', async () => {
    const db = as('alice');
    await assertFails(
      updateDoc(doc(db, 'projects/P'), settings('alice', { defaultAssignee: 'mallory' })),
    );
    await assertFails(
      updateDoc(doc(db, 'projects/P'), { ...settings('alice', {}), defaultAssignee: 42 }),
    );
  });

  it('Members, Viewers and outsiders cannot change it', async () => {
    for (const who of ['bob', 'vera', 'mallory'])
      await assertFails(
        updateDoc(doc(as(who), 'projects/P'), settings(who, { defaultAssignee: 'creator' })),
      );
  });

  it('a value left from someone who has gone does not block other settings', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'projects/P'), { defaultAssignee: 'gone' });
    });
    const db = as('alice');
    await assertSucceeds(updateDoc(doc(db, 'projects/P'), settings('alice', { name: 'House' })));
    await assertSucceeds(
      updateDoc(doc(db, 'projects/P'), settings('alice', { defaultAssignee: null })),
    );
  });

  it('a new project may start with whoever creates the task, not with someone else', async () => {
    const make = (id: string, defaultAssignee: string) => {
      const db = as('alice');
      const { project, ownerMember } = buildNewProject({
        name: 'Trip',
        key: 'TRIP',
        ownerId: 'alice',
      });
      const batch = writeBatch(db);
      batch.set(doc(db, `projects/${id}`), { ...replaceServerTime(project, ts), defaultAssignee });
      batch.set(doc(db, `projects/${id}/members/alice`), replaceServerTime(ownerMember, ts));
      return batch.commit();
    };
    await assertSucceeds(make('N1', 'creator'));
    await assertSucceeds(make('N2', 'alice'));
    await assertFails(make('N3', 'bob'));
  });
});
