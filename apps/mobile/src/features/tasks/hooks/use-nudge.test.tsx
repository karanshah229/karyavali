/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import type { NudgeTask, Role } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';

import { NUDGE_KEY, useNudge } from './use-nudge';

import type { NudgeOutcome } from '../data/nudge';

jest.mock('@/components/ui/alert-dialog', () => {
  const stub = require('@/features/tasks/__fixtures__/stubs').alertDialogStub;
  const { Pressable } = require('react-native');
  return {
    ...stub,
    AlertDialogAction: ({ children, onPress, testID }: Record<string, never>) => (
      <Pressable role="button" testID={testID} onPress={onPress}>
        {children}
      </Pressable>
    ),
  };
});
const mockToast = jest.fn();
jest.mock('@/components/ui/toast', () => ({ toast: (m: string) => mockToast(m) }));
let mockState: { dayKey: string; timeZone: string } | null = null;
jest.mock('../data/nudge', () => ({
  useNudgeState: () => mockState,
  sendNudge: jest.fn(),
}));

// 2026-12-24 12:00 in Kolkata.
const NOW = Date.UTC(2026, 11, 24, 6, 30);
const PEOPLE: Record<string, { name: string; dormant: boolean }> = {
  me: { name: 'You', dormant: false },
  a: { name: 'Amit', dormant: false },
  p: { name: 'Priya', dormant: false },
  d: { name: 'Dev', dormant: true },
};

const baseTask = (over: Partial<NudgeTask> = {}) => ({
  id: 't1',
  projectId: 'p1',
  kind: 'task',
  assigneeIds: ['a', 'p'],
  completion: { doneBy: {} },
  statusCategory: 'open',
  archived: false,
  deletedAt: null,
  ...over,
});

type Api = ReturnType<typeof useNudge>;

async function setup(
  over: {
    task?: Partial<NudgeTask>;
    viewerId?: string;
    role?: Role | null;
    projectArchived?: boolean;
    draft?: boolean;
    send?: () => Promise<NudgeOutcome>;
    online?: boolean;
  } = {},
) {
  const api: { current: Api | null } = { current: null };
  const onWhatsApp = jest.fn();
  const fallback = async (): Promise<NudgeOutcome> => ({ ok: false, code: 'x', network: false });
  const send = jest.fn(over.send ?? fallback);
  function Harness() {
    const nudge = useNudge({
      task: baseTask(over.task),
      projectArchived: over.projectArchived ?? false,
      viewerId: over.viewerId ?? 'me',
      role: over.role === undefined ? 'owner' : over.role,
      draft: over.draft ?? false,
      person: (id) => PEOPLE[id] ?? { name: 'Someone', dormant: false },
      nowMs: NOW,
      onWhatsApp,
      send,
      online: async () => over.online ?? true,
    });
    api.current = nudge;
    return nudge.element;
  }
  await render(<Harness />);
  return { api, onWhatsApp, send };
}

beforeEach(() => {
  mockState = null;
  mockToast.mockClear();
});

describe('KD-39 Nudge in the T3 ⋯ menu', () => {
  it('is offered to an Owner of an open task, naming who it reminds', async () => {
    const { api } = await setup();
    expect(api.current?.options).toHaveLength(1);
    expect(api.current?.options[0]).toMatchObject({
      key: NUDGE_KEY,
      label: 'Nudge',
      description: 'Remind Amit and Priya to finish it',
      disabled: false,
      testID: TestIds.task.menuNudge,
    });
  });

  it('goes to the approver of a task that waits for them (KD-91)', async () => {
    const task = { completion: { doneBy: { a: 1 } }, waitingFor: 'p' };
    const { api } = await setup({ task, viewerId: 'a', role: null });
    expect(api.current?.options[0]?.description).toBe('Remind Priya to approve it');
    const own = await setup({ task, viewerId: 'p' });
    expect(own.api.current?.options).toEqual([]);
  });

  it('is offered to a Member who did not create the task, never reminding themself', async () => {
    // 'p' is an assignee and a Member; 'me' created the task.
    const { api } = await setup({ viewerId: 'p', role: 'member' });
    expect(api.current?.options[0]).toMatchObject({
      key: NUDGE_KEY,
      description: 'Remind Amit to finish it',
      disabled: false,
    });
    const other = await setup({ viewerId: 'x', role: 'member' });
    expect(other.api.current?.options[0]?.description).toBe('Remind Amit and Priya to finish it');
  });

  it.each([
    ['an assigned Viewer', { viewerId: 'a', role: 'viewer' }],
    ['an assignee outside the project', { viewerId: 'a', role: null }],
  ] as const)('is offered to %s, never reminding themself', async (_what, over) => {
    // Anyone who can change the task's Status nudges, members of the project or not.
    const { api } = await setup(over);
    expect(api.current?.options[0]).toMatchObject({
      key: NUDGE_KEY,
      description: 'Remind Priya to finish it',
      disabled: false,
    });
  });

  it.each([
    ['an unassigned Viewer', { viewerId: 'v', role: 'viewer' }],
    ['a stranger', { viewerId: 'x', role: null }],
    ['a done task', { task: { statusCategory: 'done' } }],
    ['an archived task', { task: { archived: true } }],
    ['a Linked task', { task: { kind: 'mirror' } }],
    ['a task with no one else assigned', { task: { assigneeIds: ['me'] } }],
    ['everyone did their part', { task: { completion: { doneBy: { a: 1, p: 1 } } } }],
    ['an archived project', { projectArchived: true }],
    ['a new task draft', { draft: true }],
  ] as const)('is hidden for %s', async (_what, over) => {
    const { api } = await setup(over);
    expect(api.current?.options).toEqual([]);
  });

  it('is dimmed after a nudge until tomorrow', async () => {
    mockState = { dayKey: '2026-12-24', timeZone: 'Asia/Kolkata' };
    const { api } = await setup();
    expect(api.current?.options[0]).toMatchObject({
      disabled: true,
      description: 'Nudged today. You can nudge again tomorrow.',
    });
    mockState = { dayKey: '2026-12-23', timeZone: 'Asia/Kolkata' };
    const next = await setup();
    expect(next.api.current?.options[0]?.disabled).toBe(false);
  });

  it('sends the nudge and says who got it', async () => {
    const { api, send, onWhatsApp } = await setup({
      send: async () => ({
        ok: true,
        result: { ok: true, nudgedIds: ['a', 'p'], notOnAppIds: [] },
      }),
    });
    await act(async () => {
      expect(api.current?.onSelect(NUDGE_KEY)).toBe(true);
    });
    expect(send).toHaveBeenCalledWith({ projectId: 'p1', taskId: 't1' });
    expect(mockToast).toHaveBeenCalledWith('Nudged Amit and Priya');
    expect(onWhatsApp).not.toHaveBeenCalled();
    expect(api.current?.onSelect('archive')).toBe(false);
  });

  it('offers WhatsApp for assignees not on Karyavali yet', async () => {
    const { api, onWhatsApp } = await setup({
      task: { assigneeIds: ['a', 'd'] },
      send: async () => ({ ok: true, result: { ok: true, nudgedIds: ['a'], notOnAppIds: ['d'] } }),
    });
    await act(async () => {
      api.current?.onSelect(NUDGE_KEY);
    });
    expect(await screen.findByText('Nudged Amit')).toBeTruthy();
    expect(
      screen.getByText('Not on Karyavali yet: Dev. Send them a reminder on WhatsApp?'),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.task.nudgeWhatsApp));
    });
    expect(onWhatsApp).toHaveBeenCalledWith(['d']);
  });

  it('goes straight to WhatsApp when no assignee is on Karyavali yet', async () => {
    const { api, send, onWhatsApp } = await setup({ task: { assigneeIds: ['d'] } });
    expect(api.current?.options[0]?.description).toBe('On WhatsApp: Dev not on Karyavali yet');
    await act(async () => {
      api.current?.onSelect(NUDGE_KEY);
    });
    expect(send).not.toHaveBeenCalled();
    expect(onWhatsApp).toHaveBeenCalledWith(['d']);
  });

  it('explains offline, the daily limit and failures', async () => {
    const offline = await setup({ online: false });
    await act(async () => {
      offline.api.current?.onSelect(NUDGE_KEY);
    });
    expect(offline.send).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Connect to the internet to nudge.');

    const limited = await setup({
      send: async () => ({ ok: false, code: 'already_nudged', network: false }),
    });
    await act(async () => {
      limited.api.current?.onSelect(NUDGE_KEY);
    });
    expect(mockToast).toHaveBeenLastCalledWith(
      'You already nudged today. You can nudge again tomorrow.',
    );

    const failed = await setup({
      send: async () => ({ ok: false, code: 'internal', network: false }),
    });
    await act(async () => {
      failed.api.current?.onSelect(NUDGE_KEY);
    });
    expect(mockToast).toHaveBeenLastCalledWith("Couldn't nudge. Try again.");
  });
});
