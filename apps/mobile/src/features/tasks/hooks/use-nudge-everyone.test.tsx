/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import type { Completion, PlannedNudgeTask, Role } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';

import { NUDGE_EVERYONE_KEY, useNudgeEveryone } from './use-nudge-everyone';

import type { ProjectNudgeOutcome } from '../data/nudge';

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
    AlertDialogCancel: ({ children, onPress, testID }: Record<string, never>) => (
      <Pressable role="button" testID={testID} onPress={onPress}>
        {children}
      </Pressable>
    ),
  };
});
jest.mock('@/components/ui/sheet', () => ({
  ...jest.requireActual('@/components/ui/sheet'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('../components/nudge-whatsapp-sheet', () => {
  const { Text } = require('react-native');
  return {
    NudgeWhatsAppSheet: ({
      open,
      people,
    }: {
      open: boolean;
      people: { personId: string; titles: string[] }[];
    }) =>
      open ? (
        <Text testID="whatsapp-list">
          {people.map((p) => `${p.personId}:${p.titles.join('+')}`).join(',')}
        </Text>
      ) : null,
  };
});
const mockToast = jest.fn();
jest.mock('@/components/ui/toast', () => ({ toast: (m: string) => mockToast(m) }));
let mockState: { dayKey: string; timeZone: string } | null = null;
let mockToday = new Set<string>();
jest.mock('../data/nudge', () => ({
  useProjectNudgeState: () => mockState,
  useNudgedTodayTaskIds: () => mockToday,
  sendProjectNudge: jest.fn(),
}));

// 2026-12-24 12:00 in Kolkata.
const NOW = Date.UTC(2026, 11, 24, 6, 30);
const PEOPLE: Record<string, { name: string; dormant: boolean; phoneE164: string | null }> = {
  me: { name: 'You', dormant: false, phoneE164: null },
  a: { name: 'Amit', dormant: false, phoneE164: null },
  p: { name: 'Priya', dormant: false, phoneE164: null },
  d: { name: 'Dev', dormant: true, phoneE164: '+919800000001' },
};
const person = (id: string) => PEOPLE[id] ?? { name: 'Someone', dormant: false, phoneE164: null };

const task = (
  id: string,
  over: Partial<Omit<PlannedNudgeTask, 'completion'> & { completion: Completion<unknown> }> = {},
) => ({
  id,
  title: `Task ${id}`,
  kind: 'task',
  assigneeIds: ['a', 'p'],
  completion: { mode: 'any' as const, doneBy: {} },
  statusCategory: 'open',
  archived: false,
  deletedAt: null,
  ...over,
});

type Api = ReturnType<typeof useNudgeEveryone>;

async function setup(
  over: {
    tasks?: ReturnType<typeof task>[];
    role?: Role | null;
    archived?: boolean;
    personal?: boolean;
    approver?: string;
    send?: () => Promise<ProjectNudgeOutcome>;
    online?: boolean;
  } = {},
) {
  const api: { current: Api | null } = { current: null };
  const fallback = async (): Promise<ProjectNudgeOutcome> => ({
    ok: false,
    code: 'x',
    network: false,
  });
  const send = jest.fn(over.send ?? fallback);
  const tasks = over.tasks ?? [task('t1'), task('t2', { assigneeIds: ['a'] })];
  function Harness() {
    const nudge = useNudgeEveryone({
      project: {
        id: 'p1',
        name: 'Home',
        archived: over.archived ?? false,
        personal: over.personal ?? false,
        approver: over.approver ?? null,
        ownerId: 'me',
        memberIds: ['me', 'a', 'p'],
      },
      role: over.role === undefined ? 'owner' : over.role,
      viewerId: 'me',
      tasks,
      person,
      nowMs: NOW,
      send,
      online: async () => over.online ?? true,
    });
    api.current = nudge;
    return nudge.element;
  }
  await render(<Harness />);
  return { api, send };
}

beforeEach(() => {
  mockState = null;
  mockToday = new Set();
  mockToast.mockClear();
});

describe('KD-49 Nudge everyone in the J3 ⋯ menu', () => {
  it('is offered to Owners and Members, saying how many people it reminds', async () => {
    const { api } = await setup();
    expect(api.current?.action).toMatchObject({
      key: NUDGE_EVERYONE_KEY,
      label: 'Nudge everyone',
      detail: 'Remind 2 people about their open tasks',
      disabled: false,
      testID: TestIds.project.menuNudgeEveryone,
    });
    const member = await setup({ role: 'member' });
    expect(member.api.current?.action?.disabled).toBe(false);
  });

  it('asks the approver about what waits for them (KD-91)', async () => {
    const done = { completion: { mode: 'any' as const, doneBy: { a: 1 } }, assigneeIds: ['a'] };
    const { api } = await setup({ approver: 'p', tasks: [task('t1', done), task('t2', done)] });
    expect(api.current?.action?.detail).toBe('Remind 1 person about their open tasks');
    // Without an approver nobody is left to nudge about them.
    const none = await setup({ tasks: [task('t1', done)] });
    expect(none.api.current?.action?.disabled).toBe(true);
  });

  it('is not offered to Viewers, task-only people, archived or Personal projects', async () => {
    expect((await setup({ role: 'viewer' })).api.current?.action).toBeNull();
    expect((await setup({ role: null })).api.current?.action).toBeNull();
    expect((await setup({ archived: true })).api.current?.action).toBeNull();
    expect((await setup({ personal: true })).api.current?.action).toBeNull();
  });

  it('is dimmed with the reason when nothing qualifies or it was used today', async () => {
    const empty = await setup({ tasks: [task('t1', { statusCategory: 'done' })] });
    expect(empty.api.current?.action).toMatchObject({
      disabled: true,
      detail: 'No open tasks with someone to nudge',
    });
    // Tasks nudged today one by one are left out.
    mockToday = new Set(['t1', 't2']);
    const nudged = await setup();
    expect(nudged.api.current?.action?.detail).toBe('No open tasks with someone to nudge');
    mockToday = new Set();
    mockState = { dayKey: '2026-12-24', timeZone: 'Asia/Kolkata' };
    const used = await setup();
    expect(used.api.current?.action).toMatchObject({
      disabled: true,
      detail: 'Nudged everyone today. You can nudge again tomorrow.',
    });
  });

  it('confirms with the counts, then sends and says how many got it', async () => {
    const { api, send } = await setup({
      tasks: [task('t1'), task('t2', { assigneeIds: ['a'] }), task('t3', { assigneeIds: ['d'] })],
      send: async () => ({
        ok: true,
        result: { ok: true, nudgedIds: ['a', 'p'], taskCount: 2, notOnApp: [] },
      }),
    });
    await act(async () => api.current?.action?.onPress());
    expect(screen.getByText('Nudge 2 people about 2 open tasks?')).toBeTruthy();
    expect(
      screen.getByText(
        'Each person gets one reminder in their Inbox for all their tasks. 1 person not on Karyavali yet can get it on WhatsApp after.',
      ),
    ).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.project.nudgeEveryoneConfirm));
    });
    expect(send).toHaveBeenCalledWith({ projectId: 'p1' });
    expect(mockToast).toHaveBeenCalledWith('Nudged 2 people');
  });

  it('cancel sends nothing', async () => {
    const { api, send } = await setup();
    await act(async () => api.current?.action?.onPress());
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.project.nudgeEveryoneCancel));
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('offers the WhatsApp list for people not on Karyavali yet', async () => {
    const { api } = await setup({
      tasks: [task('t1', { assigneeIds: ['a', 'd'] }), task('t2', { assigneeIds: ['d'] })],
      send: async () => ({
        ok: true,
        result: {
          ok: true,
          nudgedIds: ['a'],
          taskCount: 1,
          notOnApp: [{ personId: 'd', taskIds: ['t1', 't2'] }],
        },
      }),
    });
    await act(async () => api.current?.action?.onPress());
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.project.nudgeEveryoneConfirm));
    });
    expect(await screen.findByText('Nudged 1 person')).toBeTruthy();
    expect(
      screen.getByText('Not on Karyavali yet: Dev. Send them a reminder on WhatsApp?'),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.project.nudgeEveryoneWhatsApp));
    });
    expect(screen.getByTestId('whatsapp-list')).toHaveTextContent('d:Task t1+Task t2');
  });

  it('goes straight to the WhatsApp list when nobody is on Karyavali yet', async () => {
    const { api, send } = await setup({ tasks: [task('t1', { assigneeIds: ['d'] })] });
    expect(api.current?.action?.detail).toBe('On WhatsApp: 1 person not on Karyavali yet');
    await act(async () => api.current?.action?.onPress());
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByTestId('whatsapp-list')).toHaveTextContent('d:Task t1');
  });

  it('explains offline, the daily limit and failures', async () => {
    const press = async (s: Awaited<ReturnType<typeof setup>>) => {
      await act(async () => s.api.current?.action?.onPress());
      await act(async () => {
        fireEvent.press(screen.getAllByTestId(TestIds.project.nudgeEveryoneConfirm).at(-1)!);
      });
    };
    const offline = await setup({ online: false });
    await press(offline);
    expect(offline.send).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Connect to the internet to nudge.');

    await press(
      await setup({ send: async () => ({ ok: false, code: 'already_nudged', network: false }) }),
    );
    expect(mockToast).toHaveBeenLastCalledWith(
      'You already nudged everyone today. You can nudge again tomorrow.',
    );

    await press(
      await setup({ send: async () => ({ ok: false, code: 'internal', network: false }) }),
    );
    expect(mockToast).toHaveBeenLastCalledWith("Couldn't nudge. Try again.");
  });
});
