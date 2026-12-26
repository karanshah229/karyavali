/** KD-62 server jobs: the owner reads the job and its failures; no client writes any of it. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const JOB = 'people/alice/bulkJobs/j1';
const as = (pid: string) =>
  env.authenticatedContext(`uid-${pid}`, { pid }).firestore() as unknown as Firestore;

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:28080').split(':');
  env = await initializeTestEnvironment({
    projectId: 'demo-karyavali-jobs-rules',
    firestore: {
      host: host as string,
      port: Number(port),
      rules: readFileSync(resolve(import.meta.dirname, '../../../firestore.rules'), 'utf8'),
    },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, JOB), { state: 'running', total: 2, done: 0 });
    for (const sub of ['failures', 'pages', 'parts', 'runs'])
      await setDoc(doc(db, `${JOB}/${sub}/0`), { index: 0 });
  });
});
afterAll(() => env.cleanup());

describe('bulkJobs', () => {
  it('lets the owner read the job, their running jobs and the failures', async () => {
    const db = as('alice');
    await assertSucceeds(getDoc(doc(db, JOB)));
    await assertSucceeds(
      getDocs(query(collection(db, 'people/alice/bulkJobs'), where('state', '==', 'running'))),
    );
    await assertSucceeds(getDocs(collection(db, `${JOB}/failures`)));
  });

  it('keeps what the server uses, and other people, out', async () => {
    for (const sub of ['pages', 'parts', 'runs'])
      await assertFails(getDoc(doc(as('alice'), `${JOB}/${sub}/0`)));
    await assertFails(getDoc(doc(as('bob'), JOB)));
    await assertFails(getDoc(doc(as('bob'), `${JOB}/failures/0`)));
  });

  it('lets no client start, change or delete a job', async () => {
    const db = as('alice');
    await assertFails(setDoc(doc(db, 'people/alice/bulkJobs/j2'), { state: 'running' }));
    await assertFails(setDoc(doc(db, `${JOB}/runs/1`), { at: 1 }));
    await assertFails(updateDoc(doc(db, JOB), { done: 2 }));
    await assertFails(deleteDoc(doc(db, JOB)));
  });
});
