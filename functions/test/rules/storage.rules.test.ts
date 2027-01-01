/**
 * Storage rules on the Storage emulator (with the Firestore emulator for the
 * cross-service lookups): attachments mirror task access, need a live
 * attachment doc naming the uploader, 10 MB cap, no video, thumbnails are
 * small JPEGs, no overwrite or client delete. Avatars stay as in M0.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { attachmentStoragePath, attachmentThumbPath, buildAttachment } from '@karyavali/shared';

let env: RulesTestEnvironment;

function hostPort(envVar: string, fallback: string): { host: string; port: number } {
  const [host, port] = (process.env[envVar] ?? fallback).split(':');
  return { host: host as string, port: Number(port) };
}

const storageAs = (pid: string) => env.authenticatedContext(`uid-${pid}`, { pid }).storage();
const bytes = (n: number) => new Uint8Array(n);
const FILE = attachmentStoragePath('P', 'T1', 'a1');
const THUMB = attachmentThumbPath('P', 'T1', 'a1');

function put(pid: string, path: string, size: number, contentType: string): Promise<unknown> {
  const task = storageAs(pid)
    .ref(path)
    .put(bytes(size), { contentType, customMetadata: { uploaderId: pid } });
  return new Promise((ok, fail) => {
    task.then(ok, fail);
  });
}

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

function attachmentDoc(id: string, uploaderId: string, o: Record<string, unknown> = {}) {
  return {
    ...buildAttachment(
      {
        projectId: 'P',
        taskId: 'T1',
        attachmentId: id,
        uploaderId,
        name: 'photo.jpg',
        mime: 'image/jpeg',
        size: 2000,
      },
      new Date(),
    ),
    ...o,
  };
}

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'projects/P'), {
      name: 'Home',
      key: 'HOME',
      ownerId: 'alice',
      memberIds: ['alice', 'bob', 'vera'],
      archived: false,
    });
    await setDoc(doc(db, 'projects/P/tasks/T1'), {
      title: 'Buy router',
      assigneeIds: ['carol'],
      responsibleIds: ['carol'],
      // KD-77: assigned to the task above this one.
      inheritedIds: ['dana'],
      creatorId: 'bob',
      deletedAt: null,
      archived: false,
    });
    const att = (id: string, by: string, o: Record<string, unknown> = {}) =>
      setDoc(doc(db, `projects/P/tasks/T1/attachments/${id}`), attachmentDoc(id, by, o));
    await att('a1', 'bob');
    await att('a2', 'carol', { commentId: 'c1', mime: 'application/pdf', thumbPath: null });
    await att('gone', 'bob', { deletedAt: new Date() });
    // A file already uploaded for reads.
    await ctx
      .storage()
      .ref(attachmentStoragePath('P', 'T1', 'ready'))
      .put(bytes(10), {
        contentType: 'image/jpeg',
      });
    await att('ready', 'bob');
    await ctx
      .storage()
      .ref(attachmentStoragePath('P', 'T1', 'gone'))
      .put(bytes(10), {
        contentType: 'image/jpeg',
      });
  });
});

describe('attachment uploads', () => {
  it('the uploader named on a live doc uploads the file and thumbnail', async () => {
    await assertSucceeds(put('bob', FILE, 1000, 'image/jpeg'));
    await assertSucceeds(put('bob', THUMB, 1000, 'image/jpeg'));
    await assertSucceeds(
      put('carol', attachmentStoragePath('P', 'T1', 'a2'), 1000, 'application/pdf'),
    );
  });

  it('nobody else, and nothing without a live doc', async () => {
    await assertFails(put('alice', FILE, 1000, 'image/jpeg'));
    await assertFails(put('mallory', FILE, 1000, 'image/jpeg'));
    await assertFails(put('dana', FILE, 1000, 'image/jpeg'));
    await assertFails(put('bob', attachmentStoragePath('P', 'T1', 'nodoc'), 10, 'image/jpeg'));
    await assertFails(put('bob', attachmentStoragePath('P', 'T1', 'gone'), 10, 'image/jpeg'));
    await assertFails(put('bob', 'attachments/P/T1/a1/other', 10, 'image/jpeg'));
  });

  it('caps size and type: 10 MB, matching type, no video, small JPEG thumbnails', async () => {
    await assertFails(put('bob', FILE, 10 * 1024 * 1024 + 1, 'image/jpeg'));
    await assertFails(put('bob', FILE, 1000, 'image/png'));
    await assertFails(put('bob', FILE, 1000, 'video/mp4'));
    await assertFails(put('bob', THUMB, 2 * 1024 * 1024, 'image/jpeg'));
    await assertFails(put('bob', THUMB, 1000, 'image/png'));
    // Files have no thumbnail.
    await assertFails(put('carol', attachmentThumbPath('P', 'T1', 'a2'), 100, 'image/jpeg'));
  });

  it('no overwrite and no client delete', async () => {
    await assertFails(put('bob', attachmentStoragePath('P', 'T1', 'ready'), 10, 'image/jpeg'));
    await assertFails(
      storageAs('bob')
        .ref(attachmentStoragePath('P', 'T1', 'ready'))
        .delete(),
    );
  });
});

describe('attachment reads', () => {
  const ready = attachmentStoragePath('P', 'T1', 'ready');
  it('mirror task access: members, viewers, assignees, people assigned above', async () => {
    for (const p of ['alice', 'bob', 'vera', 'carol', 'dana'])
      await assertSucceeds(storageAs(p).ref(ready).getMetadata());
    await assertFails(storageAs('mallory').ref(ready).getMetadata());
    await assertFails(env.unauthenticatedContext().storage().ref(ready).getMetadata());
  });

  it('KD-103: being in the project with own tasks only opens no file of another task', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'projects/P/taskPeople/erin'), { personId: 'erin', state: 'in' });
      await setDoc(doc(db, 'projectCards/P'), { accessIds: ['erin'], taskPeopleIds: ['erin'] });
    });
    await assertFails(storageAs('erin').ref(ready).getMetadata());
    await assertFails(put('erin', FILE, 1000, 'image/jpeg'));
  });

  it('a deleted attachment is not readable', async () => {
    await assertFails(
      storageAs('bob')
        .ref(attachmentStoragePath('P', 'T1', 'gone'))
        .getMetadata(),
    );
  });
});

describe('avatars and everything else', () => {
  it('avatars: owner writes images, signed-in users read', async () => {
    await assertSucceeds(put('bob', 'avatars/bob/a.jpg', 100, 'image/jpeg'));
    await assertFails(put('bob', 'avatars/alice/a.jpg', 100, 'image/jpeg'));
    await assertSucceeds(storageAs('alice').ref('avatars/bob/a.jpg').getMetadata());
  });

  it('other paths are closed', async () => {
    await assertFails(put('bob', 'random/file', 10, 'text/plain'));
  });
});
