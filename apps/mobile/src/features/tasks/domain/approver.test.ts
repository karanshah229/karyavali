import { NO_APPROVER } from '@karyavali/shared';

import type { TaskDoc } from '@/data/types';

import { approverPeople, approverRow, finishedBy, taskApproverChoices } from './approver';
import { circleIntent, completionGate, moveToDoneIntent, needsConfirm } from './completion-flow';
import { makeProject, makeTask, ts } from '../__fixtures__/tasks';

const NAMES: Record<string, string> = { me: 'You', raj: 'Rajesh', amit: 'Amit' };
const nameOf = (id: string) => NAMES[id] ?? 'Someone';
const people = { memberIds: ['me', 'raj', 'amit'] };
/** Amit's project, where Rajesh approves. */
const project = makeProject({ ...people, ownerId: 'amit', approver: 'raj' });
const everyone = (doneBy: Record<string, unknown> = {}, over: Partial<TaskDoc> = {}) =>
  makeTask({ assigneeIds: ['me', 'amit'], completion: { mode: 'all', doneBy }, ...over } as never);
const anyone = (doneBy: Record<string, unknown> = {}, over: Partial<TaskDoc> = {}) =>
  makeTask({ assigneeIds: ['me'], completion: { mode: 'any', doneBy }, ...over } as never);

describe('the circle with an approver (KD-94)', () => {
  it('asks, takes back, and says who it waits for', () => {
    expect(circleIntent(anyone(), 'me', project)).toEqual({
      kind: 'ask',
      completes: true,
      approverId: 'raj',
    });
    expect(circleIntent(anyone({ me: ts(1) }), 'me', project)).toEqual({ kind: 'part-undone' });
    expect(circleIntent(anyone({ me: ts(1) }), 'amit', project)).toEqual({
      kind: 'approver-only',
      waiting: true,
      approverId: 'raj',
    });
  });

  it('Everyone completes: the last part asks; nobody else finishes it for everyone', () => {
    expect(circleIntent(everyone(), 'me', project)).toMatchObject({
      kind: 'ask',
      completes: false,
    });
    expect(circleIntent(everyone({ amit: ts(1) }), 'me', project)).toMatchObject({
      completes: true,
    });
    const other = makeProject({
      ...people,
      memberIds: ['me', 'raj', 'amit', 'bob'],
      approver: 'raj',
    });
    expect(circleIntent(everyone(), 'bob', other)).toEqual({
      kind: 'approver-only',
      waiting: false,
      approverId: 'raj',
    });
  });

  it('the approver finishes as before, and approves what waits', () => {
    expect(circleIntent(anyone(), 'raj', project)).toEqual({ kind: 'complete' });
    expect(circleIntent(anyone({ me: ts(1) }), 'raj', project)).toEqual({ kind: 'approve' });
    expect(circleIntent(everyone(), 'raj', project)).toEqual({ kind: 'complete-for-everyone' });
  });

  it('the Owner approves while the named person cannot', () => {
    const p = { ...project, cannotApprove: ['raj'] };
    expect(circleIntent(anyone({ me: ts(1) }), 'amit', p)).toEqual({ kind: 'approve' });
    expect(circleIntent(anyone(), 'raj', p)).toMatchObject({ kind: 'ask', approverId: 'amit' });
  });

  it('a task that says No approver is as before', () => {
    expect(circleIntent(anyone({}, { approver: NO_APPROVER }), 'me', project)).toEqual({
      kind: 'complete',
    });
  });

  it('moving into Done asks as the circle does, but never takes back', () => {
    expect(moveToDoneIntent(anyone(), 'me', project)).toMatchObject({ kind: 'ask' });
    expect(moveToDoneIntent(anyone({ me: ts(1) }), 'me', project)).toEqual({
      kind: 'approver-only',
      waiting: true,
      approverId: 'raj',
    });
    expect(moveToDoneIntent(anyone(), 'raj', project)).toBeNull();
    expect(moveToDoneIntent(anyone(), 'me', makeProject())).toBeNull();
    expect(moveToDoneIntent(anyone({}, { statusCategory: 'done' }), 'me', project)).toBeNull();
  });

  it('asks about blockers once it would be finished, never "for everyone"', () => {
    const blocked = { openBlockerCount: 1, openBlockerIds: ['b1'] };
    const gate = (task: TaskDoc, pid: string) =>
      completionGate(task, pid, circleIntent(task, pid, project));
    expect(gate(everyone({}, blocked), 'me')).toEqual({ notDoneIds: [], blocked: false });
    expect(gate(anyone({}, blocked), 'me')).toEqual({ notDoneIds: [], blocked: true });
    expect(gate(anyone({ me: ts(1) }, blocked), 'raj')).toEqual({ notDoneIds: [], blocked: true });
    expect(needsConfirm(gate(anyone({ me: ts(1) }), 'raj'))).toBe(false);
  });
});

describe('the Approver row and menu (KD-94)', () => {
  it('names the person and where they are named', () => {
    const none = makeProject(people);
    expect(approverRow(makeTask(), none, 'me', nameOf)).toBeNull();
    expect(approverRow(makeTask(), project, 'me', nameOf)?.value).toBe('Rajesh · from the project');
    expect(approverRow(makeTask({ approver: 'me' }), project, 'me', nameOf)?.value).toBe('You');
    expect(approverRow(makeTask({ approver: 'none' }), project, 'me', nameOf)?.value).toBe(
      'No approver',
    );
  });

  it('says that the Owner approves while the person cannot', () => {
    const p = { ...project, cannotApprove: ['raj'] };
    expect(approverRow(makeTask(), p, 'me', nameOf)?.note).toBe(
      "Rajesh can't approve here. Amit does.",
    );
    expect(approverRow(makeTask(), p, 'amit', nameOf)?.note).toBe(
      "Rajesh can't approve here. You do.",
    );
  });

  it('offers the Owner and Members, not Viewers; pending people say so', () => {
    const row = (personId: string, role: 'owner' | 'member' | 'viewer', pending = false) => ({
      personId,
      role,
      pending,
      name: nameOf(personId),
      isYou: personId === 'me',
    });
    const list = approverPeople([
      row('me', 'owner'),
      row('raj', 'member', true),
      row('amit', 'viewer'),
    ]);
    expect(list.map((c) => [c.label, !!c.detail])).toEqual([
      ['You', false],
      ['Rajesh', true],
    ]);
    expect(taskApproverChoices(project, nameOf)[0]?.detail).toBe('Now: Rajesh');
    expect(taskApproverChoices(makeProject(), nameOf)[0]?.detail).toBe('Now: No approver');
  });

  it('counts the waiting tasks that a change would finish', () => {
    const tasks = [
      anyone({ me: ts(1) }),
      anyone(),
      anyone({ me: ts(1) }, { approver: 'amit' }),
      anyone({ me: ts(1) }, { statusCategory: 'done' }),
    ];
    const to = (approver: string) =>
      finishedBy(tasks, project, (task) => ({ task, project: { ...project, approver } }));
    expect(to('none')).toBe(1);
    expect(to('amit')).toBe(0);
  });
});
