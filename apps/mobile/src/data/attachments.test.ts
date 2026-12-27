import { useAuthStore } from '@/stores/auth';

import { useAttachmentOutbox } from './attachment-outbox';
import {
  __setOnline,
  addAttachment,
  deleteAttachment,
  retryUpload,
  setTaskCover,
  toAttachmentDoc,
} from './attachments';

const mockSetDoc = jest.fn((..._args: unknown[]) => Promise.resolve());
const mockBatchUpdate = jest.fn();
const mockUpdateDoc = jest.fn((..._args: unknown[]) => Promise.resolve());
jest.mock('@react-native-firebase/firestore', () => ({
  collection: jest.fn((_db: unknown, path: string) => ({ path })),
  doc: jest.fn((parent: { path?: string } | unknown, path?: string) => ({
    id: 'gen1',
    path: path ?? `${(parent as { path: string }).path}/gen1`,
  })),
  serverTimestamp: jest.fn(() => 'SERVER_TS'),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  // One batch is one write: `set` is what setDoc was, `update` what goes with it.
  writeBatch: jest.fn(() => {
    let ack: Promise<unknown> = Promise.resolve();
    return {
      set: (...args: unknown[]) => (ack = mockSetDoc(...args)),
      update: (...args: unknown[]) => mockBatchUpdate(...args),
      commit: () => ack,
    };
  }),
  onSnapshot: jest.fn(() => () => undefined),
}));

type Snap = { bytesTransferred: number; totalBytes: number };
const mockPutFile = jest.fn();
const mockGetDownloadURL = jest.fn((..._args: unknown[]) =>
  Promise.reject(new Error('object-not-found')),
);
jest.mock('@react-native-firebase/storage', () => ({
  ref: jest.fn((_s: unknown, path: string) => ({ path })),
  putFile: (...args: unknown[]) => mockPutFile(...args),
  getDownloadURL: (...args: unknown[]) => mockGetDownloadURL(...args),
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}), storage: () => ({}) }));
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({ exists: false, delete: jest.fn() })),
}));
jest.mock('@/stores/pending-writes', () => ({ trackWrite: (p: Promise<unknown>) => p }));

/** A putFile task that succeeds (after reporting progress) or fails with `code`. */
function task(code?: string) {
  let progress: ((s: Snap) => void) | null = null;
  return {
    cancel: jest.fn(),
    on: jest.fn((_e: string, cb: (s: Snap) => void) => {
      progress = cb;
    }),
    then: (ok: () => void, fail: (e: unknown) => void) => {
      progress?.({ bytesTransferred: 5, totalBytes: 10 });
      if (code) fail({ code });
      else ok();
      return Promise.resolve();
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const t = { projectId: 'p1', id: 't1' };
const photo = {
  name: 'photo.jpg',
  mime: 'image/jpeg',
  size: 1234,
  uri: 'file:///doc/photo.jpg',
  thumbUri: 'file:///doc/thumb.jpg',
  width: 2048,
  height: 1536,
};

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  useAttachmentOutbox.getState().reset();
  __setOnline(true);
});

describe('toAttachmentDoc', () => {
  it('fills defaults and drops incomplete docs', () => {
    const doc = toAttachmentDoc(
      'a1',
      { uploaderId: 'me', name: 'x.pdf', mime: 'application/pdf', storagePath: 's', size: 3 },
      { pending: true, fromCache: true },
    );
    expect(doc).toMatchObject({ id: 'a1', thumbPath: null, commentId: null, deletedAt: null });
    expect(doc?.createdAtMs).toBeNull();
    expect(toAttachmentDoc('a2', { name: 'x' }, { pending: false, fromCache: false })).toBeNull();
  });
});

describe('addAttachment and the outbox', () => {
  it('writes the doc first, then uploads thumb and file and clears the entry', async () => {
    mockPutFile.mockImplementation(() => task());
    const id = addAttachment(t, photo, { commentId: 'c1', attachmentId: 'a1' });
    expect(id).toBe('a1');
    const [ref, data] = mockSetDoc.mock.calls[0] as [{ path: string }, Record<string, unknown>];
    expect(ref.path).toBe('projects/p1/tasks/t1/attachments/a1');
    expect(data).toMatchObject({
      uploaderId: 'me',
      name: 'photo.jpg',
      commentId: 'c1',
      storagePath: 'attachments/p1/t1/a1/file',
      thumbPath: 'attachments/p1/t1/a1/thumb',
    });
    await flush();
    await flush();
    expect(mockPutFile).toHaveBeenCalledTimes(2);
    expect(mockPutFile.mock.calls[0]?.[0]).toEqual({ path: 'attachments/p1/t1/a1/thumb' });
    expect(mockPutFile.mock.calls[0]?.[2]).toEqual({
      contentType: 'image/jpeg',
      customMetadata: { uploaderId: 'me' },
    });
    expect(mockPutFile.mock.calls[1]?.[0]).toEqual({ path: 'attachments/p1/t1/a1/file' });
    expect(useAttachmentOutbox.getState().entries).toEqual({});
  });

  it('carries on when an interrupted upload already stored the thumbnail', async () => {
    mockGetDownloadURL.mockResolvedValueOnce('https://thumb' as never);
    mockPutFile
      .mockImplementationOnce(() => task('storage/unauthorized'))
      .mockImplementationOnce(() => task());
    addAttachment(t, photo, { attachmentId: 'a9' });
    await flush();
    await flush();
    await flush();
    expect(mockPutFile).toHaveBeenLastCalledWith(
      { path: 'attachments/p1/t1/a9/file' },
      expect.anything(),
      expect.anything(),
    );
    expect(useAttachmentOutbox.getState().entries).toEqual({});
  });

  it('waits offline and marks a refused upload failed, then retries', async () => {
    __setOnline(false);
    mockPutFile.mockImplementation(() => task('storage/quota-exceeded'));
    addAttachment(
      t,
      {
        ...photo,
        thumbUri: null,
        mime: 'application/pdf',
        name: 'a.pdf',
        width: null,
        height: null,
      },
      {
        attachmentId: 'a2',
      },
    );
    await flush();
    expect(mockPutFile).not.toHaveBeenCalled();
    expect(useAttachmentOutbox.getState().entries.a2?.state).toBe('waiting');

    __setOnline(true);
    retryUpload('a2'); // no-op on waiting entries, but kicks the queue
    await flush();
    await flush();
    expect(useAttachmentOutbox.getState().entries.a2?.state).toBe('failed');

    mockPutFile.mockImplementation(() => task());
    retryUpload('a2');
    await flush();
    await flush();
    expect(useAttachmentOutbox.getState().entries.a2).toBeUndefined();
  });

  it('drops the upload when the doc write is refused', async () => {
    mockSetDoc.mockImplementationOnce(() => Promise.reject({ code: 'permission-denied' }));
    addAttachment(t, photo, { attachmentId: 'a3' });
    await flush();
    await flush();
    expect(mockPutFile).not.toHaveBeenCalled();
    expect(useAttachmentOutbox.getState().entries.a3).toBeUndefined();
  });
});

describe('the photo that finishes a task (KD-91)', () => {
  it('writes my part with the photo, and says when it has arrived', async () => {
    mockPutFile.mockImplementation(() => task());
    addAttachment(t, photo, { attachmentId: 'a1', finishes: true });
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    const [ref, patch] = mockBatchUpdate.mock.calls[0] as [{ path: string }, object];
    expect(ref.path).toBe('projects/p1/tasks/t1');
    expect(patch).toMatchObject({ 'completion.photos.me': 'a1' });
    await flush();
    await flush();
    const [upRef, up] = mockUpdateDoc.mock.calls[0] as [{ path: string }, object];
    expect(upRef.path).toBe('projects/p1/tasks/t1/attachments/a1');
    expect(up).toMatchObject({ uploadedAt: 'SERVER_TS' });
  });

  it('says nothing while the upload waits or failed; trying again finishes it', async () => {
    __setOnline(false);
    addAttachment(t, photo, { attachmentId: 'a1', finishes: true });
    await flush();
    expect(useAttachmentOutbox.getState().entries.a1).toMatchObject({ finishes: true });
    mockPutFile.mockImplementation(() => task('storage/quota-exceeded'));
    __setOnline(true);
    retryUpload('a1');
    await flush();
    await flush();
    expect(useAttachmentOutbox.getState().entries.a1?.state).toBe('failed');
    expect(mockUpdateDoc).not.toHaveBeenCalled();
    mockPutFile.mockImplementation(() => task());
    retryUpload('a1');
    await flush();
    await flush();
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
  });

  it('an ordinary attachment finishes nothing', async () => {
    mockPutFile.mockImplementation(() => task());
    addAttachment(t, photo, { attachmentId: 'a1' });
    await flush();
    await flush();
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });
});

describe('delete and cover', () => {
  it('soft-deletes and forgets a queued upload', () => {
    __setOnline(false);
    addAttachment(t, photo, { attachmentId: 'a4' });
    deleteAttachment(t, { id: 'a4', deletedAt: null });
    const [ref, patch] = mockUpdateDoc.mock.calls[0] as [{ path: string }, Record<string, unknown>];
    expect(ref.path).toBe('projects/p1/tasks/t1/attachments/a4');
    expect(patch).toMatchObject({ deletedAt: 'SERVER_TS', lastModifiedBy: 'me' });
    expect(useAttachmentOutbox.getState().entries.a4).toBeUndefined();
  });

  it('sets and clears the cover on the task', () => {
    setTaskCover(t, { id: 'a5', mime: 'image/png', deletedAt: null });
    setTaskCover(t, null);
    expect(mockUpdateDoc.mock.calls[0]?.[1]).toMatchObject({ coverAttachmentId: 'a5' });
    expect(mockUpdateDoc.mock.calls[1]?.[1]).toMatchObject({ coverAttachmentId: null });
    expect(() => setTaskCover(t, { id: 'a6', mime: 'application/pdf', deletedAt: null })).toThrow();
  });
});
