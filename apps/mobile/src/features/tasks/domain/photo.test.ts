import type { TaskDoc } from '@/data/types';

import { waitingWords } from './approver';
import { circleIntent, moveToDoneIntent, photoStep } from './completion-flow';
import { makeProject, makeTask, ts } from '../__fixtures__/tasks';

const people = { memberIds: ['me', 'raj', 'amit'] };
/** Amit's project; I am not its Owner. */
const project = makeProject({ ...people, ownerId: 'amit' });
const approved = makeProject({ ...people, ownerId: 'amit', approver: 'raj' });

const task = (
  assigneeIds: string[],
  completion: Record<string, unknown> = {},
  over: Partial<TaskDoc> = {},
) =>
  makeTask({
    needsPhoto: true,
    creatorId: 'amit',
    assigneeIds,
    completion: { mode: 'any', doneBy: {}, ...completion },
    ...over,
  } as never);
const step = (t: TaskDoc, pid: string, p = project) =>
  photoStep(t, pid, p, circleIntent(t, pid, p));

describe('what finishing takes (KD-91)', () => {
  it('a photo from the person who does the work', () => {
    expect(step(task(['me']), 'me')).toBe('photo');
    expect(step(task(['me']), 'me', approved)).toBe('photo');
  });

  it('who gives the work: a question, or a choice when they could take one', () => {
    expect(step(task(['me']), 'amit')).toBe('without');
    expect(step(task(['amit']), 'amit')).toBe('photo-or-not');
    expect(step(task([]), 'amit')).toBe('photo-or-not');
    expect(step(task(['me']), 'raj', approved)).toBe('without');
  });

  it('Everyone completes: my own photo, never for the others', () => {
    const both = task(['me', 'raj'], { mode: 'all' });
    expect(step(both, 'me')).toBe('photo');
    expect(photoStep(both, 'me', project, { kind: 'move-to-done' })).toBe('photo');
    const other = makeProject({ memberIds: ['me', 'raj', 'amit', 'bob'], ownerId: 'amit' });
    expect(photoStep(both, 'bob', other, { kind: 'complete-for-everyone' })).toBe('theirs');
    expect(photoStep(both, 'amit', other, { kind: 'complete-for-everyone' })).toBe('without');
  });

  it('one person assigned in "Everyone completes": only their photo counts', () => {
    const one = task(['raj'], { mode: 'all' });
    expect(step(one, 'me')).toBe('theirs');
    expect(step(one, 'raj')).toBe('photo');
    expect(step(one, 'amit')).toBe('without');
  });

  it('moving to Done never takes my finished part back', () => {
    const mineDone = task(['me', 'raj'], {
      mode: 'all',
      doneBy: { me: ts(1) },
      photos: { me: 'a1' },
    });
    expect(moveToDoneIntent(mineDone, 'me', project)).toEqual({ kind: 'photo-theirs' });
  });

  it('nothing for a task that needs none, or that takes back', () => {
    expect(step(task(['me'], {}, { needsPhoto: false }), 'me')).toBeNull();
    expect(step(task(['me'], { photos: { me: 'a1' } }), 'me')).toBeNull();
  });
});

describe('while the photo is on its way', () => {
  const sent = task(['me'], { photos: { me: 'a1' } });
  it('the circle takes it back, moving to Done says that it waits', () => {
    expect(circleIntent(sent, 'me', project)).toEqual({ kind: 'part-undone' });
    expect(moveToDoneIntent(sent, 'me', project)).toEqual({ kind: 'photo-waiting' });
  });
  it('has its own words, then the words of the approver', () => {
    expect(waitingWords(sent, approved)).toBe('Waiting for the photo');
    const arrived = task(['me'], { photos: { me: 'a1' }, doneBy: { me: ts(1) } });
    expect(waitingWords(arrived, approved)).toBe('Waiting for approval');
    expect(waitingWords(task(['me']), project)).toBeNull();
  });
});
