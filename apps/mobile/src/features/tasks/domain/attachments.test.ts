import { ATTACHMENT_MAX_BYTES } from '@karyavali/shared';

import { AS } from '../attachment-strings';
import {
  finalCheck,
  gridSlice,
  middleTruncate,
  mimeOf,
  nameFor,
  nameOf,
  precheck,
  rejectionLines,
  stripRoom,
  tileSize,
  tileState,
  anyWaiting,
} from './attachments';

describe('picked files', () => {
  it('takes the MIME type from the picker, else from the extension', () => {
    expect(mimeOf({ uri: 'file:///a', name: 'x.bin', mime: 'Image/HEIC' })).toBe('image/heic');
    expect(mimeOf({ uri: 'file:///a', name: 'Report.PDF', mime: null })).toBe('application/pdf');
    expect(mimeOf({ uri: 'file:///clip.mov', name: null, mime: null })).toBe('video/quicktime');
    expect(mimeOf({ uri: 'file:///a', name: null, mime: null, kind: 'image' })).toBe('image/jpeg');
    expect(mimeOf({ uri: 'file:///a', name: 'noext', mime: '' })).toBe('application/octet-stream');
    // "Choose file" gives this for files it doesn't know: the name knows better (KD-87).
    expect(mimeOf({ uri: 'file:///a', name: 'x.JPG', mime: 'application/octet-stream' })).toBe(
      'image/jpeg',
    );
  });

  it('names files without paths and gives photos a default name', () => {
    expect(nameOf({ uri: 'file:///x/IMG_1.HEIC', name: null }, 'image/heic')).toBe('IMG_1.HEIC');
    expect(nameOf({ uri: 'file:///x/abc', name: null }, 'image/jpeg')).toBe('abc.jpg');
    expect(nameOf({ uri: 'file:///x/', name: '' }, 'image/jpeg', 2)).toBe('photo-3.jpg');
    expect(nameOf({ uri: 'file:///x', name: 'a/b.pdf' }, 'application/pdf')).toBe('a_b.pdf');
  });

  it('refuses videos at once and checks images only after compression', () => {
    expect(precheck({ uri: 'u', name: 'v.mp4', mime: 'video/mp4', size: 10 })).toEqual({
      name: 'v.mp4',
      reason: 'video',
    });
    expect(precheck({ uri: 'u', name: 'p', mime: null, size: 1, kind: 'video' })?.reason).toBe(
      'video',
    );
    // A 30 MB camera photo shrinks under 10 MB: not refused before compression.
    expect(
      precheck({ uri: 'u', name: 'p.jpg', mime: 'image/jpeg', size: 30 * 1024 * 1024 }),
    ).toBeNull();
    expect(
      precheck({
        uri: 'u',
        name: 'big.pdf',
        mime: 'application/pdf',
        size: ATTACHMENT_MAX_BYTES + 1,
      }),
    ).toEqual({ name: 'big.pdf', reason: 'too_big' });
    // GIFs are uploaded as picked, so their size counts now.
    expect(
      precheck({ uri: 'u', name: 'a.gif', mime: 'image/gif', size: ATTACHMENT_MAX_BYTES + 1 })
        ?.reason,
    ).toBe('too_big');
    expect(precheck({ uri: 'u', name: 'doc.pdf', mime: 'application/pdf', size: null })).toBeNull();
    expect(precheck({ uri: '', name: 'Trip', mime: null, size: null, kind: 'folder' })).toEqual({
      name: 'Trip',
      reason: 'invalid',
    });
  });

  it('checks the prepared file against the 10 MB limit', () => {
    expect(finalCheck({ name: 'a.jpg', mime: 'image/jpeg', size: 1000 })).toBeNull();
    expect(
      finalCheck({ name: 'a.jpg', mime: 'image/jpeg', size: ATTACHMENT_MAX_BYTES + 1 })?.reason,
    ).toBe('too_big');
    expect(finalCheck({ name: 'a.jpg', mime: 'image/jpeg', size: 0 })?.reason).toBe('invalid');
  });

  it('writes one line per refused file and one for videos', () => {
    expect(
      rejectionLines([
        { name: 'a.mp4', reason: 'video' },
        { name: 'b.mov', reason: 'video' },
        { name: 'big.pdf', reason: 'too_big' },
      ]),
    ).toEqual([AS.errors.video, 'big.pdf is over 10 MB.']);
  });

  it('allows at most 4 files per comment', () => {
    expect(stripRoom(0)).toBe(4);
    expect(stripRoom(3)).toBe(1);
    expect(stripRoom(6)).toBe(0);
  });
});

describe('nameFor', () => {
  it('names a picture after what it was saved as', () => {
    expect(nameFor('IMG_1.HEIC', 'image/jpeg')).toBe('IMG_1.jpg');
    expect(nameFor('Screenshot 1.png', 'image/jpeg')).toBe('Screenshot 1.jpg');
    expect(nameFor('logo.png', 'image/png')).toBe('logo.png');
    expect(nameFor('a.JPEG', 'image/jpeg')).toBe('a.JPEG');
    expect(nameFor('.webp', 'image/png')).toBe('photo.png');
  });
});

describe('grid', () => {
  it('shows the first 6 tiles until expanded', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(gridSlice(items, false)).toEqual({ visible: [1, 2, 3, 4, 5, 6], hiddenCount: 2 });
    expect(gridSlice(items, true).visible).toHaveLength(8);
    expect(gridSlice([1, 2], false)).toEqual({ visible: [1, 2], hiddenCount: 0 });
  });

  it('fits 3 columns with 8 pt gaps', () => {
    expect(tileSize(358)).toBe(114);
    expect(tileSize(0)).toBe(0);
  });

  it('middle-truncates long names and keeps the extension', () => {
    const out = middleTruncate('a-very-long-quarterly-report-final-v2.pdf', 20);
    expect(out).toHaveLength(20);
    expect(out.endsWith('v2.pdf')).toBe(true);
    expect(out).toContain('…');
    expect(middleTruncate('short.pdf')).toBe('short.pdf');
  });
});

describe('tileState', () => {
  it('maps outbox entries to tile states', () => {
    expect(tileState({ outbox: null, online: true })).toEqual({ kind: 'ready' });
    expect(tileState({ outbox: { state: 'waiting', progress: 0 }, online: true }).kind).toBe(
      'waiting',
    );
    expect(tileState({ outbox: { state: 'uploading', progress: 0.42 }, online: true })).toEqual({
      kind: 'uploading',
      progress: 0.42,
    });
    // Offline: an interrupted upload reads as waiting.
    expect(tileState({ outbox: { state: 'uploading', progress: 0.4 }, online: false }).kind).toBe(
      'waiting',
    );
    expect(tileState({ outbox: { state: 'failed', progress: 0 }, online: true }).kind).toBe(
      'failed',
    );
    expect(tileState({ outbox: null, online: true, remoteMissing: true }).kind).toBe('pending');
    expect(tileState({ outbox: { state: 'uploading', progress: 7 }, online: true })).toEqual({
      kind: 'uploading',
      progress: 1,
    });
  });

  it('says "Waiting to upload" when any tile waits', () => {
    expect(anyWaiting([{ kind: 'ready' }, { kind: 'waiting' }])).toBe(true);
    expect(anyWaiting([{ kind: 'ready' }])).toBe(false);
  });
});
