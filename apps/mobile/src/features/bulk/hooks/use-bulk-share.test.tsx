/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as React from 'react';
import { AppState, Linking, Share, Text } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { logShare, logShares, useWhatsAppInstalled } from '@/features/tasks/data/share';
import { useAuthStore } from '@/stores/auth';

import { BLOCKERS_MS, useBulkShare } from './use-bulk-share';

import type { BulkTask } from '../data/bulk-write';

jest.mock('@/features/tasks/data/share', () => ({
  logShare: jest.fn(),
  logShares: jest.fn(),
  useWhatsAppInstalled: jest.fn(() => true),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
let mockTemplates: { id: string; name: string; body: string }[];
let mockUses: Record<string, unknown>[];
jest.mock('@/data/share-templates', () => ({
  useShareTemplates: () => ({ data: mockTemplates, loading: false }),
  useShareTemplateUses: () => ({ data: mockUses, loading: false }),
  setShareTemplateUse: jest.fn(),
}));
let mockRelations: { data: unknown[]; loading: boolean };
const mockFetchTask = jest.fn();
const mockSubtasks = jest.fn();
jest.mock('@/data', () => ({
  useRelations: () => mockRelations,
  fetchTask: (...args: unknown[]) => mockFetchTask(...args),
  useSubtasks: (_: string, id: string | null) => mockSubtasks(id),
  useSubtasksSharedWithMe: () => ({ data: [], loading: true, error: null }),
}));
jest.mock('../data/bulk-write', () => ({}));
jest.mock('@/features/members/hooks/use-person-directory', () => {
  const numbers: Record<string, string | undefined> = {
    amit: '+919000000001',
    rajesh: '+919000000002',
  };
  const names: Record<string, string> = { amit: 'Amit', rajesh: 'Rajesh', priya: 'Priya' };
  const directory = {
    get: (id: string) => ({
      personId: id,
      name: names[id] ?? 'Karan',
      dormant: id === 'rajesh',
      phoneE164: numbers[id] ?? null,
    }),
  };
  return { usePersonDirectory: () => directory };
});
jest.mock('@/components/ui/action-sheet', () => {
  const R = require('react');
  return {
    // Closing the sheet reports back, as the real one does once it is gone.
    ControlledSheet: ({
      open,
      onClose,
      children,
    }: {
      open: boolean;
      onClose(): void;
      children: unknown;
    }) => {
      const was = R.useRef(open);
      R.useEffect(() => {
        if (was.current && !open) onClose();
        was.current = open;
      });
      return children;
    },
  };
});

const T = TestIds.share;
const home = makeProject();
const shop = makeProject({ id: 'shop', name: 'Shop' });
const item = (id: string, assigneeIds: string[], patch: Partial<TaskDoc> = {}): BulkTask => {
  const task = makeTask({ id, title: `Task ${id}`, assigneeIds, ...patch });
  return { task, project: task.projectId === 'shop' ? shop : home, role: 'viewer' };
};
const stop = jest.fn();
function Harness({ items }: { items: readonly BulkTask[] }) {
  const { allowed, open, element } = useBulkShare({ items, stop });
  return (
    <>
      {allowed ? <Text testID="share" onPress={open} /> : null}
      {element}
    </>
  );
}
const press = async (id: string) => {
  await fireEvent.press(screen.getByTestId(id));
  await act(async () => undefined);
};
const openWith = async (items: readonly BulkTask[]) => {
  await render(<Harness items={items} />);
  await press('share');
};
let appState: ((s: string) => void) | null = null;
const goAndComeBack = async () => {
  await act(async () => appState?.('background'));
  await act(async () => appState?.('active'));
};
const openURL = jest.spyOn(Linking, 'openURL');
/** The number and the text of the last chat opened. */
const lastChat = () => {
  const url = new URL(openURL.mock.lastCall?.[0] as string);
  return { to: url.pathname.slice(1), text: url.searchParams.get('text') ?? '' };
};

beforeEach(() => {
  jest.clearAllMocks();
  (useWhatsAppInstalled as jest.Mock).mockReturnValue(true);
  mockRelations = { data: [], loading: false };
  mockTemplates = [];
  mockUses = [];
  mockSubtasks.mockReturnValue({ data: [], loading: false, error: null, answered: true });
  openURL.mockResolvedValue(undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState = handler as (s: string) => void;
    return { remove: jest.fn() } as never;
  });
  useAuthStore.setState({ pid: 'me' });
});
afterEach(() => jest.useRealTimers());

describe('several tasks', () => {
  const items = [
    item('a', ['amit', 'me']),
    item('b', ['amit', 'rajesh'], { projectId: 'shop' }),
    item('c', ['priya']),
    item('d', ['me']),
  ];

  it('says how many tasks each person gets and which nobody gets', async () => {
    await openWith(items);
    expect(screen.getByTestId(T.row('amit'))).toHaveTextContent(/2 tasks/);
    expect(screen.getByTestId(T.row('rajesh'))).toHaveTextContent(
      /1 task · Not on Karyavali yet · Gets the install link/,
    );
    expect(screen.getByTestId(T.row('priya'))).toHaveTextContent(/1 task · No phone number/);
    expect(screen.getByTestId(T.note)).toHaveTextContent(/^1 task has nobody else assigned/);
    expect(screen.getByTestId(T.send)).toHaveTextContent('Send to 2 people');
    expect(screen.getByTestId(T.preview)).toHaveTextContent(/2 tasks for you in Karyavali/);
  });

  it('sends one message each, records task by task, then stops selecting', async () => {
    jest.useFakeTimers();
    await openWith(items);
    await press(T.send);
    expect(lastChat().to).toBe('919000000001');
    expect(lastChat().text).toMatch(/^Hi Amit,[^]*Task a[^]*Task b/);
    expect(lastChat().text).not.toMatch(/Task [cd]/);
    await goAndComeBack();
    expect(screen.getByTestId(T.next)).toHaveTextContent('Next: Rajesh');
    await press(T.nextOpen);
    expect(lastChat().to).toBe('919000000002');
    expect(lastChat().text).toMatch(/Get Karyavali and sign in/);
    await goAndComeBack();
    expect(screen.getByTestId(T.done)).toHaveTextContent('Shared with Amit and Rajesh');
    expect(stop).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(2000));
    expect(stop).toHaveBeenCalledTimes(1);
    expect((logShares as jest.Mock).mock.calls).toEqual([
      [
        [
          { projectId: home.id, taskId: 'a', personIds: ['amit'] },
          { projectId: 'shop', taskId: 'b', personIds: ['amit', 'rajesh'] },
        ],
      ],
    ]);
  });

  it('records nothing for someone who was skipped', async () => {
    await openWith(items);
    await press(T.send);
    await goAndComeBack();
    await press(T.nextSkip);
    expect(logShares).toHaveBeenCalledWith([
      { projectId: home.id, taskId: 'a', personIds: ['amit'] },
      { projectId: 'shop', taskId: 'b', personIds: ['amit'] },
    ]);
  });

  it('keeps the tasks ticked when the sheet is closed without sharing', async () => {
    await openWith(items);
    await press(T.cancel);
    expect(screen.queryByTestId(T.sheet)).toBeNull();
    expect(stop).not.toHaveBeenCalled();
    expect(logShares).not.toHaveBeenCalled();
  });

  it('sends the whole list to any chat', async () => {
    await openWith(items);
    await press(T.withoutPerson);
    expect(lastChat().to).toBe('');
    expect(lastChat().text).toMatch(
      /^4 tasks in Karyavali:[^]*Task a[^]*Task b[^]*Task c[^]*Task d/,
    );
    expect(stop).toHaveBeenCalled();
    expect(logShares).not.toHaveBeenCalled();
  });

  it('offers only the chat picker when nobody else is assigned', async () => {
    await openWith([item('a', ['me']), item('b', [])]);
    expect(screen.getByTestId(T.send)).toHaveTextContent('Choose a chat on WhatsApp');
    expect(screen.queryByTestId(T.note)).toBeNull();
    await press(T.send);
    expect(lastChat().text).toMatch(/^2 tasks in Karyavali:/);
  });

  it('sends a long list as numbered messages and says so', async () => {
    const many = Array.from({ length: 120 }, (_, i) => item(`t${i}`, ['amit']));
    await openWith(many);
    expect(screen.getByTestId(T.row('amit'))).toHaveTextContent(/120 tasks · \d messages/);
    expect(screen.getByTestId(T.note)).toHaveTextContent(/sent as numbered messages/);
    await press(T.send);
    await goAndComeBack();
    expect(screen.getByTestId(T.next)).toHaveTextContent(/^Next: Amit, message 2 of \d$/);
    // Closed here: only the tasks of the first message were shared.
    const first = (lastChat().text.match(/\*Task /g) ?? []).length;
    expect(first).toBeLessThan(120);
    await press(T.nextSkip);
    while (screen.queryByTestId(T.nextSkip)) await press(T.nextSkip);
    expect((logShares as jest.Mock).mock.calls[0]?.[0]).toHaveLength(first);
  });

  it('leaves Linked tasks out and says so', async () => {
    await openWith([...items.slice(0, 2), item('m', [], { kind: 'mirror' })]);
    expect(screen.getByTestId(T.note)).toHaveTextContent(/1 is skipped: it is a Linked task/);
    await press(T.withoutPerson);
    expect(lastChat().text).toMatch(/^2 tasks in Karyavali:/);
  });

  it('gives the whole list to the share sheet without WhatsApp', async () => {
    (useWhatsAppInstalled as jest.Mock).mockReturnValue(false);
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await openWith(items);
    await press(T.send);
    expect(share).toHaveBeenCalledWith({
      message: expect.stringMatching(/^4 tasks in Karyavali:/),
    });
  });
});

describe('templates for several tasks (KD-98)', () => {
  const TT = TestIds.shareTemplates;
  const items = [item('a', ['amit', 'me']), item('b', ['amit', 'rajesh'], { projectId: 'shop' })];
  const pick = async (id: string) => {
    await press(TT.shareRow);
    await press(TT.shareOption(id));
  };

  it('starts with the simple list, whatever single tasks use', async () => {
    mockTemplates = [{ id: 'mine', name: 'Team', body: 'Team: {title}' }];
    mockUses = [
      { scope: 'global', projectId: null, statusId: null, taskId: null, templateId: 'mine' },
      { scope: 'project', projectId: 'shop', statusId: null, taskId: null, templateId: 'mine' },
    ];
    await openWith(items);
    expect(screen.getByLabelText('Template, Simple list')).toBeOnTheScreen();
    await press(TT.shareRow);
    expect(screen.getByTestId(TT.shareOption('list'))).toBeChecked();
    expect(screen.getByTestId(TT.shareOption('mine'))).not.toBeChecked();
    expect(screen.queryByTestId(TT.shareUseForTask)).toBeNull();
    await press(T.send);
    expect(lastChat().text).toMatch(/1\. \*Task a\*\nhttps:/);
  });

  it('writes each task with the picked template and greets once', async () => {
    await openWith(items);
    await pick('builtin_detailed');
    expect(screen.getByLabelText('Template, Detailed')).toBeOnTheScreen();
    await press(T.send);
    const { text } = lastChat();
    expect(text.match(/Hi Amit,/g)).toHaveLength(1);
    expect(text).toMatch(/Task a[^]*Project: Home setup[^]*Task b[^]*Project: Shop/);
    expect(text).toContain('Also assigned: Karan');
  });

  it('goes back to the simple list, and starts with it the next time', async () => {
    await openWith(items);
    await pick('builtin_short');
    expect(screen.getByTestId(T.preview)).toHaveTextContent(/HOME-12/);
    await press(TT.shareOption('list'));
    expect(screen.getByTestId(T.preview)).not.toHaveTextContent(/HOME-12/);
    await press(TT.shareOption('builtin_short'));
    await press(T.cancel);
    await press('share');
    expect(screen.getByLabelText('Template, Simple list')).toBeOnTheScreen();
  });

  it('says when the name comes with every task', async () => {
    mockTemplates = [{ id: 'mine', name: 'Team', body: '{name}, please do {title}' }];
    await openWith(items);
    expect(screen.queryByTestId(TT.shareNote)).toBeNull();
    await pick('mine');
    expect(screen.getByTestId(TT.shareNote)).toHaveTextContent(/the name comes with every task/);
    await press(T.withoutPerson);
    expect(lastChat().text).toMatch(/^2 tasks in Karyavali:/);
  });

  it('reads what blocks the tasks only for a template that says it, and waits for it', async () => {
    jest.useFakeTimers();
    mockRelations = { data: [], loading: true };
    mockFetchTask.mockResolvedValue({ title: 'Configure network', deletedAt: null });
    const tree = [item('a', ['amit'], { openBlockerIds: ['x'] }), item('b', ['amit'])];
    await openWith(tree);
    expect(screen.getByTestId(T.send)).toBeEnabled();
    await pick('builtin_short');
    expect(screen.getByTestId(T.send)).toBeEnabled();
    await press(TT.shareOption('builtin_detailed'));
    expect(screen.getByTestId(T.send)).toBeDisabled();
    mockRelations = {
      data: [{ otherProjectId: 'shop', otherTaskId: 'x', deletedAt: null }],
      loading: false,
    };
    await screen.rerender(<Harness items={tree} />);
    await act(async () => undefined);
    expect(screen.getByTestId(T.send)).toBeEnabled();
    await press(T.send);
    expect(lastChat().text.match(/Blocked by: Configure network/g)).toHaveLength(1);
  });

  it('reads the subtasks only for a template that says them, and waits for them', async () => {
    const read = { data: [makeTask({ id: 's', title: 'Order it' })], loading: false, error: null };
    mockSubtasks.mockReturnValue({ data: [], loading: true, error: null });
    await openWith(items);
    await pick('builtin_short');
    expect(mockSubtasks).not.toHaveBeenCalled();
    await press(TT.shareOption('builtin_detailed'));
    expect(screen.getByTestId(T.send)).toBeDisabled();
    // The simple list doesn't say them.
    await press(TT.shareOption('list'));
    expect(screen.getByTestId(T.send)).toBeEnabled();
    const none = { ...read, data: [] };
    mockSubtasks.mockImplementation((id) => (id === 'a' ? read : none));
    await press(TT.shareOption('builtin_detailed'));
    expect(screen.getByTestId(T.send)).toBeEnabled();
    await press(T.send);
    expect(lastChat().text.match(/Subtasks: /g)).toHaveLength(1);
    expect(lastChat().text).toMatch(/Task a[^]*Subtasks: Order it[^]*Task b/);
  });

  it('says when some subtasks are not here', async () => {
    mockSubtasks.mockReturnValue({ data: [], loading: false, error: 'permission-denied' });
    await openWith([item('a', ['amit'], { subtaskCount: 2 }), item('b', ['amit'])]);
    expect(screen.queryByText(/Some subtasks couldn't be loaded/)).toBeNull();
    await pick('builtin_detailed');
    expect(screen.getByTestId(T.note)).toHaveTextContent(/Some subtasks couldn't be loaded/);
    expect(screen.getByTestId(T.send)).toBeEnabled();
  });

  it('opens the templates from the sheet and keeps the tasks ticked', async () => {
    await openWith(items);
    await press(TT.shareRow);
    await press(TT.shareManage);
    expect(router.push).toHaveBeenCalledWith('/profile/share-templates');
    expect(stop).not.toHaveBeenCalled();
  });
});

it('is not there for Linked tasks only', async () => {
  await render(<Harness items={[item('m', [], { kind: 'mirror' })]} />);
  expect(screen.queryByTestId('share')).toBeNull();
});

describe('one task', () => {
  it('opens the sheet of its own page, with its blockers', async () => {
    mockRelations.data = [{ otherProjectId: 'shop', otherTaskId: 'x', deletedAt: null }];
    mockFetchTask.mockResolvedValue({ title: 'Configure network', deletedAt: null });
    await openWith([item('a', ['amit', 'me'], { openBlockerIds: ['x'] })]);
    expect(mockFetchTask).toHaveBeenCalledWith('shop', 'x');
    expect(screen.getByTestId(TestIds.shareTemplates.shareRow)).toHaveTextContent(/Detailed/);
    await press(T.send);
    expect(lastChat().text).toMatch(/^Hi Amit,\n\n\*Task a\*[^]*Blocked by: Configure network/);
    await goAndComeBack();
    expect(logShare).toHaveBeenCalledWith({
      projectId: home.id,
      taskId: 'a',
      personIds: ['amit'],
    });
  });

  it('does not wait long for the blockers', async () => {
    jest.useFakeTimers();
    mockRelations.loading = true;
    await openWith([item('a', ['amit'], { openBlockerIds: ['x'] })]);
    expect(screen.queryByTestId(T.sheet)).toBeNull();
    await act(async () => jest.advanceTimersByTime(BLOCKERS_MS));
    expect(screen.getByTestId(T.sheet)).toBeOnTheScreen();
  });
});
