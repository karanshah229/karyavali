/**
 * F-4d ix (D11) rules: personal WhatsApp templates and where they are used. Owner-only, shape
 * and size checked; built-in ids cannot be written; a use doc's id must match its place.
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
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  buildShareTemplate,
  buildShareTemplateUse,
  editShareTemplate,
  paths,
  replaceServerTime,
} from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const as = (pid: string): Firestore =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;
const ts = serverTimestamp();
const template = (o: Record<string, unknown> = {}) => ({
  ...replaceServerTime(
    buildShareTemplate({ name: 'Team', body: 'Hi {name}', existingCount: 0 }),
    ts,
  ),
  ...o,
});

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
});

describe('shareTemplates', () => {
  it('only the owner reads and writes', async () => {
    const ref = doc(as('alice'), paths.shareTemplate('alice', 't1'));
    await assertSucceeds(setDoc(ref, template()));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(updateDoc(ref, replaceServerTime(editShareTemplate({ body: 'Yo' }), ts)));
    await assertFails(getDoc(doc(as('bob'), paths.shareTemplate('alice', 't1'))));
    await assertFails(setDoc(doc(as('bob'), paths.shareTemplate('alice', 't2')), template()));
    await assertFails(deleteDoc(doc(as('bob'), paths.shareTemplate('alice', 't1'))));
    await assertSucceeds(deleteDoc(ref));
  });

  it('checks shape and sizes', async () => {
    const ref = doc(as('alice'), paths.shareTemplate('alice', 't1'));
    await assertFails(setDoc(ref, template({ name: '' })));
    await assertFails(setDoc(ref, template({ name: 'x'.repeat(41) })));
    await assertFails(setDoc(ref, template({ body: '' })));
    await assertFails(setDoc(ref, template({ body: 'x'.repeat(1001) })));
    await assertFails(setDoc(ref, template({ extra: true })));
    await assertSucceeds(
      setDoc(ref, template({ body: 'x'.repeat(1000), copiedFrom: 'builtin_short' })),
    );
  });

  it('built-in ids cannot be written', async () => {
    await assertFails(
      setDoc(doc(as('alice'), paths.shareTemplate('alice', 'builtin_detailed')), template()),
    );
  });
});

describe('shareTemplateUses', () => {
  const put = (pid: string, id: string, data: Record<string, unknown>) =>
    setDoc(doc(as(pid), paths.shareTemplateUse('alice', id)), data);
  const use = (target: Parameters<typeof buildShareTemplateUse>[0], templateId = 't1') => {
    const u = buildShareTemplateUse(target, templateId);
    return { id: u.id, data: { ...replaceServerTime(u.data, ts) } as Record<string, unknown> };
  };

  it('accepts each place with its own id, owner only', async () => {
    for (const target of [
      { scope: 'global' },
      { scope: 'project', projectId: 'P' },
      { scope: 'status', projectId: 'P', statusId: 'doing' },
      { scope: 'task', projectId: 'P', taskId: 'T1' },
    ] as const) {
      const u = use(target);
      await assertSucceeds(put('alice', u.id, u.data));
      await assertFails(put('bob', u.id, u.data));
    }
    await assertSucceeds(getDoc(doc(as('alice'), paths.shareTemplateUse('alice', 'global'))));
    await assertFails(getDoc(doc(as('bob'), paths.shareTemplateUse('alice', 'global'))));
    await assertSucceeds(deleteDoc(doc(as('alice'), paths.shareTemplateUse('alice', 'global'))));
  });

  it('rejects mismatched ids and bad shapes', async () => {
    const p = use({ scope: 'project', projectId: 'P' });
    await assertFails(put('alice', 'project~Q', p.data));
    await assertFails(put('alice', 'global', p.data));
    const s = use({ scope: 'status', projectId: 'P', statusId: 'doing' });
    await assertFails(put('alice', s.id, { ...s.data, taskId: 'T1' }));
    await assertFails(put('alice', s.id, { ...s.data, templateId: '' }));
    await assertFails(put('alice', s.id, { ...s.data, scope: 'board' }));
    await assertFails(put('alice', s.id, { ...s.data, extra: 1 }));
    const g = use({ scope: 'global' });
    await assertFails(put('alice', g.id, { ...g.data, projectId: 'P' }));
  });
});
