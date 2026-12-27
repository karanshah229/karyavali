/** KD-91 Needs a photo: who finishes how, without Firestore. */
import { describe, expect, it } from 'vitest';
import {
  completeTask,
  ContractError,
  defaultColumns,
  finishWithPhoto,
  isWaitingForPhoto,
  lacksPhoto,
  mayFinishWithoutPhoto,
  mayMoveOut,
  maySwitchNeedsPhoto,
  moveTask,
  photoUploaded,
  planBulk,
  planBulkMove,
  sendBackTask,
  setNeedsPhoto,
  waitingPhotoIds,
  waitsForPhotoOf,
  type BulkItem,
  type Completion,
} from '../src';

const columns = defaultColumns();
const idOf = (category: string) => columns.find((c) => c.category === category)?.id ?? '';
const open = idOf('open');
const done = idOf('done');

const project = {
  columns,
  ownerId: 'owner',
  memberIds: ['owner', 'maker', 'asha', 'ravi'],
  cannotApprove: [],
  approver: null as string | null,
};
const withApprover = { ...project, approver: 'ravi' };
const completion = (
  mode: 'any' | 'all',
  doneBy: Record<string, number>,
  photos?: Record<string, string>,
) => ({ mode, doneBy, ...(photos ? { photos } : {}) }) as Completion<number>;
const task = (over: Record<string, unknown> = {}) => ({
  id: 't',
  kind: 'task' as const,
  columnId: open,
  statusCategory: 'open' as 'open' | 'done',
  assigneeIds: ['asha'],
  completion: completion('any', {}),
  creatorId: 'maker',
  needsPhoto: true,
  ...over,
});

describe('who can finish it without a photo', () => {
  it.each([
    ['the Owner', task(), project, 'owner', true],
    ['the creator', task(), project, 'maker', true],
    ['a creator who is assigned', task({ assigneeIds: ['maker'] }), project, 'maker', false],
    ['a creator who left', task({ creatorId: 'gone' }), project, 'gone', false],
    ['the person assigned', task(), project, 'asha', false],
    ['the approver', task(), withApprover, 'ravi', true],
    ['the Owner beside an approver', task(), withApprover, 'owner', false],
    ['anyone, when it needs none', task({ needsPhoto: false }), project, 'asha', true],
  ])('%s', (_name, t, p, who, expected) => {
    expect(mayFinishWithoutPhoto(t, p, who)).toBe(expected);
  });

  it('completing and moving to Done are refused for everyone else', () => {
    const input = (actorId: string) => ({ task: task(), project, actorId, order: 'a1' });
    expect(() => completeTask(input('asha'), 1)).toThrow(ContractError);
    expect(() => moveTask({ ...input('asha'), columnId: done }, 1)).toThrow(ContractError);
    expect(completeTask(input('maker'), 1)).toMatchObject({ statusCategory: 'done' });
    expect(moveTask({ ...input('owner'), columnId: done }, 1)).toMatchObject({ columnId: done });
    const doing = { ...input('asha'), columnId: idOf('in_progress') };
    expect(() => moveTask(doing, 1)).not.toThrow();
  });

  it('only they take it out of the project', () => {
    expect(mayMoveOut(task(), project, 'asha')).toBe(false);
    expect(mayMoveOut(task(), project, 'maker')).toBe(true);
    expect(mayMoveOut(task(), withApprover, 'owner')).toBe(true);
  });
});

describe('the switch', () => {
  it('is for the Owner and the creator; an assigned creator only turns it on', () => {
    expect(maySwitchNeedsPhoto(task(), project, 'owner')).toBe(true);
    expect(maySwitchNeedsPhoto(task(), project, 'maker')).toBe(true);
    expect(maySwitchNeedsPhoto(task(), project, 'asha')).toBe(false);
    const own = { assigneeIds: ['maker'] };
    expect(maySwitchNeedsPhoto(task(own), project, 'maker')).toBe(false);
    expect(maySwitchNeedsPhoto(task({ ...own, needsPhoto: false }), project, 'maker')).toBe(true);
    expect(setNeedsPhoto('maker', true, 1)).toMatchObject({ needsPhoto: true });
  });
});

describe('waiting for the photo', () => {
  const sent = task({ completion: completion('any', {}, { asha: 'a1' }) });

  it('is a photo without its part', () => {
    expect(waitsForPhotoOf(sent, 'asha')).toBe(true);
    expect(isWaitingForPhoto(sent)).toBe(true);
    const arrived = task({ completion: completion('any', { asha: 1 }, { asha: 'a1' }) });
    expect(isWaitingForPhoto(arrived)).toBe(false);
    expect(isWaitingForPhoto({ ...sent, statusCategory: 'done' as const })).toBe(false);
  });

  it('Everyone completes: only once everybody has finished', () => {
    const both = { assigneeIds: ['asha', 'ravi'] };
    const one = task({ ...both, completion: completion('all', {}, { asha: 'a1' }) });
    expect(waitingPhotoIds(one)).toEqual(['asha']);
    expect(isWaitingForPhoto(one)).toBe(false);
    const all = task({ ...both, completion: completion('all', { ravi: 1 }, { asha: 'a1' }) });
    expect(isWaitingForPhoto(all)).toBe(true);
  });

  it('lacks nothing once it waits for approval', () => {
    const arrived = task({ completion: completion('any', { asha: 1 }, { asha: 'a1' }) });
    expect(lacksPhoto(arrived, withApprover)).toBe(false);
    expect(lacksPhoto(sent, withApprover)).toBe(true);
  });
});

describe('the writes', () => {
  it('finishes with an attachment, and says when it has arrived', () => {
    expect(finishWithPhoto('asha', 'a1', 5)).toMatchObject({ 'completion.photos.asha': 'a1' });
    expect(() => finishWithPhoto('asha', 'a/1')).toThrow(ContractError);
    expect(photoUploaded('asha', 5)).toMatchObject({ uploadedAt: 5, lastModifiedBy: 'asha' });
  });

  it('sending it back takes a new photo', () => {
    expect(sendBackTask('ravi', null, 5, true)).toHaveProperty(['completion.photos']);
    expect(sendBackTask('ravi', null, 5)).not.toHaveProperty(['completion.photos']);
  });
});

describe('many tasks at once', () => {
  const item = (over: Record<string, unknown> = {}) =>
    ({ task: task(over), project, role: 'member' }) as unknown as BulkItem;
  it('completing and moving to Done skip it, also for who could go without', () => {
    for (const pid of ['asha', 'maker'])
      for (const plan of [
        planBulk('complete', [item()], { pid }),
        planBulk('status', [item()], { pid, columnId: done }),
      ])
        expect(plan).toMatchObject({ change: [], skipped: [{ reason: 'needs_photo' }] });
  });
  it('only who may finish it takes it to another project', () => {
    expect(planBulkMove([item()], { pid: 'asha' }).skipped).toMatchObject([
      { reason: 'photo_owner' },
    ]);
    expect(planBulkMove([item()], { pid: 'maker' }).change).toHaveLength(1);
  });
});
