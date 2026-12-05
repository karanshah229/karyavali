import {
  isTransientUploadError,
  nextOutboxState,
  outboxForTask,
  useAttachmentOutbox,
} from './attachment-outbox';

const base = {
  projectId: 'p',
  taskId: 't',
  commentId: null,
  name: 'a.jpg',
  mime: 'image/jpeg',
  size: 10,
  fileUri: 'file:///a',
  thumbUri: 'file:///a-thumb',
};

beforeEach(() => useAttachmentOutbox.getState().reset());

describe('attachment outbox store', () => {
  it('adds entries as waiting, patches and removes them', () => {
    const s = useAttachmentOutbox.getState();
    s.add({ ...base, id: 'a1' });
    expect(useAttachmentOutbox.getState().entries.a1).toMatchObject({
      state: 'waiting',
      progress: 0,
      attempts: 0,
    });
    s.patch('a1', { state: 'uploading', progress: 0.5 });
    expect(useAttachmentOutbox.getState().entries.a1?.progress).toBe(0.5);
    s.patch('missing', { progress: 1 });
    expect(Object.keys(useAttachmentOutbox.getState().entries)).toEqual(['a1']);
    s.remove('a1');
    expect(useAttachmentOutbox.getState().entries).toEqual({});
  });

  it('lists one task’s entries oldest first', () => {
    const entries = {
      b: { ...base, id: 'b', createdAt: 2, state: 'waiting', progress: 0, attempts: 0 },
      a: { ...base, id: 'a', createdAt: 1, state: 'waiting', progress: 0, attempts: 0 },
      c: {
        ...base,
        id: 'c',
        taskId: 'other',
        createdAt: 0,
        state: 'waiting',
        progress: 0,
        attempts: 0,
      },
    } as const;
    expect(outboxForTask(entries, 't').map((e) => e.id)).toEqual(['a', 'b']);
  });
});

describe('outbox transitions', () => {
  it('moves waiting → uploading → failed → waiting', () => {
    expect(nextOutboxState('waiting', 'start')).toBe('uploading');
    expect(nextOutboxState('uploading', 'fail')).toBe('failed');
    expect(nextOutboxState('failed', 'retry')).toBe('waiting');
    expect(nextOutboxState('uploading', 'offline')).toBe('waiting');
  });

  it('ignores events that do not apply', () => {
    expect(nextOutboxState('failed', 'start')).toBe('failed');
    expect(nextOutboxState('waiting', 'fail')).toBe('waiting');
    expect(nextOutboxState('uploading', 'retry')).toBe('uploading');
    expect(nextOutboxState('uploading', 'progress')).toBe('uploading');
  });

  it('retries network errors and early permission refusals, not cancels', () => {
    expect(isTransientUploadError('storage/retry-limit-exceeded', 5)).toBe(true);
    expect(isTransientUploadError('storage/unknown', 9)).toBe(true);
    // The doc may not be on the server yet: a few tries, then failed.
    expect(isTransientUploadError('storage/unauthorized', 1)).toBe(true);
    expect(isTransientUploadError('storage/unauthorized', 3)).toBe(false);
    expect(isTransientUploadError('storage/cancelled', 1)).toBe(false);
    expect(isTransientUploadError('storage/quota-exceeded', 1)).toBe(false);
    expect(isTransientUploadError(null, 1)).toBe(true);
  });
});
