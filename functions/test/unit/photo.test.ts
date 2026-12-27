/** KD-91 Needs a photo: what the triggers decide, without Firestore. */
import { describe, expect, it } from 'vitest';
import {
  arrivedFor,
  finishedWithoutPhoto,
  photoFixes,
  photoOwner,
  reopenedFor,
} from '../../src/photos/plan';

type Doc = Record<string, unknown>;
const project = { ownerId: 'owner', memberIds: ['owner', 'asha', 'ravi'] };
const task = (over: Doc = {}): Doc => ({
  kind: 'task',
  statusCategory: 'open',
  assigneeIds: ['asha'],
  creatorId: 'owner',
  needsPhoto: true,
  completion: { mode: 'any', doneBy: {} },
  ...over,
});
const parts = (photos: Doc, doneBy: Doc = {}, mode = 'any') => ({
  completion: { mode, doneBy, photos },
});
const done = { statusCategory: 'done' };

describe('a photo that arrives', () => {
  it('finishes the part of the person who took it, once', () => {
    expect(photoOwner(task(parts({ asha: 'a1' })), 'a1')).toBe('asha');
    expect(arrivedFor(task(parts({ asha: 'a1' })), 'a1')).toBe('asha');
    expect(arrivedFor(task(parts({ asha: 'a1' })), 'other')).toBeNull();
    expect(arrivedFor(task(parts({ asha: 'a1' }, { asha: 1 })), 'a1')).toBeNull();
    expect(arrivedFor(task({ ...parts({ asha: 'a1' }), ...done }), 'a1')).toBeNull();
  });
});

describe('a photo that is deleted', () => {
  it('opens that part again before the task is done, never after', () => {
    const arrived = parts({ asha: 'a1' }, { asha: 1 });
    expect(reopenedFor(task(arrived), 'a1')).toBe('asha');
    expect(reopenedFor(task({ ...arrived, ...done }), 'a1')).toBeNull();
    expect(reopenedFor(task({ ...arrived, needsPhoto: false }), 'a1')).toBeNull();
    // It never arrived: nobody waits for it any more.
    expect(reopenedFor(task({ ...parts({ asha: 'a1' }), needsPhoto: false }), 'a1')).toBe('asha');
  });
});

describe('after a write of the task', () => {
  it('a part taken back needs a new photo', () => {
    const before = task(parts({ asha: 'a1' }, { asha: 1 }));
    expect(photoFixes(before, task(parts({ asha: 'a1' })))).toEqual({ drop: ['asha'], finish: [] });
  });
  it('a photo on its way is left alone', () => {
    const waiting = task(parts({ asha: 'a1' }));
    expect(photoFixes(task(), waiting)).toEqual({ drop: [], finish: [] });
    expect(photoFixes(waiting, { ...waiting, title: 'New' })).toEqual({ drop: [], finish: [] });
  });
  it('turning the switch off finishes who was waiting', () => {
    const waiting = task(parts({ asha: 'a1' }));
    expect(photoFixes(waiting, { ...waiting, needsPhoto: false })).toEqual({
      drop: [],
      finish: ['asha'],
    });
  });
});

describe('finished without a photo, for History', () => {
  it('says so only when one was missing', () => {
    const doneWith = (c: Doc) => task({ ...c, ...done });
    expect(finishedWithoutPhoto(task(), doneWith(parts({}, { owner: 1 })), project)).toBe(true);
    const with1 = parts({ asha: 'a1' }, { asha: 1 });
    expect(finishedWithoutPhoto(task(parts({ asha: 'a1' })), doneWith(with1), project)).toBe(false);
    expect(
      finishedWithoutPhoto(task({ needsPhoto: false }), doneWith(parts({}, { asha: 1 })), project),
    ).toBe(false);
  });
});
