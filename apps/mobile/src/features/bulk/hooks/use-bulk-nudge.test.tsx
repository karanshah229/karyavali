/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as React from 'react';
import { Text } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask, ts } from '@/features/tasks/__fixtures__/tasks';
import { sendNudge, sendTasksNudge } from '@/features/tasks/data/nudge';
import { useAuthStore } from '@/stores/auth';

import { useBulkNudge } from './use-bulk-nudge';

import type { BulkTask } from '../data/bulk-write';

let mockNudged = new Set<string>();
jest.mock('@/features/tasks/data/nudge', () => ({
  useNudgedTaskIds: () => mockNudged,
  sendNudge: jest.fn(),
  sendTasksNudge: jest.fn(),
}));
jest.mock('../data/bulk-write', () => ({}));
jest.mock('@/data', () => ({}));
let mockOnline = true;
jest.mock('@/hooks/use-network', () => ({ isOnlineNow: () => Promise.resolve(mockOnline) }));
const mockToast = jest.fn();
jest.mock('@/components/ui/toast', () => ({
  toast: Object.assign((text: string, o?: { description?: string }) => mockToast(text, o), {
    dismiss: jest.fn(),
  }),
}));
jest.mock('@/components/ui/sheet', () => ({ runAfterSheetsClose: (fn: () => void) => fn() }));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
const mockUsePeople = jest.fn();
jest.mock('@/features/members/hooks/use-person-directory', () => {
  const directory = {
    get: (id: string) => ({
      personId: id,
      name: `Name ${id}`,
      dormant: id.startsWith('new'),
      phoneE164: null,
    }),
  };
  return {
    usePersonDirectory: (ids: string[]) => {
      mockUsePeople(ids);
      return directory;
    },
  };
});
jest.mock('@/features/tasks/components/nudge-whatsapp-sheet', () => {
  const { Text: T } = require('react-native');
  const R = require('react');
  return {
    NudgeWhatsAppSheet: (p: { open: boolean; people: unknown; onClose(): void }) =>
      p.open
        ? R.createElement(T, { testID: 'whatsapp', onPress: p.onClose }, JSON.stringify(p.people))
        : null,
  };
});

const home = makeProject();
const shop = makeProject({ id: 'shop', name: 'Shop' });
const item = (id: string, assigneeIds: string[], patch: Partial<TaskDoc> = {}): BulkTask => {
  const task = makeTask({ id, title: `Task ${id}`, assigneeIds, ...patch });
  return { task, project: task.projectId === 'shop' ? shop : home, role: 'owner' };
};
const ref = (i: BulkTask) => ({ projectId: i.task.projectId, taskId: i.task.id });

const stop = jest.fn();
function Harness({ items }: { items: readonly BulkTask[] }) {
  const { allowed, nudge, element } = useBulkNudge({ items, stop });
  return (
    <>
      {allowed ? <Text testID="nudge" onPress={nudge} /> : null}
      {element}
    </>
  );
}
const press = async (id: string) => {
  await fireEvent.press(screen.getByTestId(id));
  await act(async () => undefined);
};
const answer = (nudgedIds: string[], notOnApp: unknown[] = []) => ({
  ok: true,
  result: { ok: true, nudgedIds, taskCount: 2, notOnApp },
});
const several = sendTasksNudge as jest.Mock;
const single = sendNudge as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockNudged = new Set();
  mockOnline = true;
  useAuthStore.setState({ pid: 'me' });
});

describe('useBulkNudge (KD-61)', () => {
  it('nudges tasks of several projects with one call, without asking', async () => {
    const items = [item('a', ['bob']), item('b', ['bob', 'kim'], { projectId: 'shop' })];
    several.mockResolvedValue(answer(['bob', 'kim']));
    await render(<Harness items={items} />);
    await press('nudge');
    await waitFor(() => expect(stop).toHaveBeenCalled());
    expect(several.mock.calls).toEqual([[{ tasks: items.map(ref) }]]);
    expect(single).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Nudged 2 people', expect.anything());
  });

  it('sends one task as its own page does', async () => {
    const only = item('a', ['bob']);
    single.mockResolvedValue({
      ok: true,
      result: { ok: true, nudgedIds: ['bob'], notOnAppIds: [] },
    });
    await render(<Harness items={[only]} />);
    await press('nudge');
    expect(single).toHaveBeenCalledWith(ref(only));
    expect(several).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Nudged Name bob', expect.anything());
  });

  it('nudges the approver about a task that waits for them (KD-91)', async () => {
    const waits = item('a', ['bob'], {
      approver: 'kim',
      completion: { mode: 'any', doneBy: { bob: ts(1) } },
    });
    const only = {
      ...waits,
      project: { ...home, ownerId: 'me', memberIds: ['me', 'bob', 'kim'] },
    };
    single.mockResolvedValue({
      ok: true,
      result: { ok: true, nudgedIds: ['kim'], notOnAppIds: [] },
    });
    await render(<Harness items={[only]} />);
    await press('nudge');
    expect(single).toHaveBeenCalledWith(ref(only));
    expect(mockUsePeople).toHaveBeenLastCalledWith(['bob', 'kim']);
  });

  it('says what is skipped first, and leaves tasks nudged today out', async () => {
    mockNudged = new Set(['b']);
    const items = [item('a', ['bob']), item('b', ['bob']), item('c', ['me']), item('d', ['bob'])];
    several.mockResolvedValue(answer(['bob']));
    await render(<Harness items={items} />);
    await press('nudge');
    expect(screen.getByText('Nudge about 2 of 4 tasks?')).toBeOnTheScreen();
    expect(
      screen.getByText(
        '1 is skipped: nobody else has to finish it.\n1 is skipped: you already nudged about it today.',
      ),
    ).toBeOnTheScreen();
    expect(several).not.toHaveBeenCalled();
    await press(TestIds.bulk.confirm);
    expect(several).toHaveBeenCalledWith({
      tasks: [ref(items[0] as BulkTask), ref(items[3] as BulkTask)],
    });
  });

  it('is there when all were nudged today, only to say so; not when nobody is on them', async () => {
    mockNudged = new Set(['a']);
    const view = await render(<Harness items={[item('a', ['bob'])]} />);
    await press('nudge');
    expect(mockToast).toHaveBeenCalledWith(
      'You already nudged today. You can nudge again tomorrow.',
      undefined,
    );
    expect(single).not.toHaveBeenCalled();
    await view.rerender(<Harness items={[item('b', ['me']), item('c', [])]} />);
    expect(screen.queryByTestId('nudge')).toBeNull();
  });

  it('needs a connection, and keeps the selection when it fails', async () => {
    const items = [item('a', ['bob']), item('b', ['bob'])];
    mockOnline = false;
    await render(<Harness items={items} />);
    await press('nudge');
    expect(mockToast).toHaveBeenLastCalledWith(
      'Connect to the internet to nudge.',
      expect.anything(),
    );
    expect(several).not.toHaveBeenCalled();
    mockOnline = true;
    several.mockResolvedValue({ ok: false, code: 'internal', network: false });
    await press('nudge');
    expect(mockToast).toHaveBeenLastCalledWith("Couldn't nudge. Try again.", expect.anything());
    expect(stop).not.toHaveBeenCalled();
  });

  it('offers WhatsApp, one entry per person with all their tasks, then stops selecting', async () => {
    const items = [
      item('a', ['bob', 'new1']),
      item('b', ['new1'], { projectId: 'shop' }),
      item('c', ['new2']),
    ];
    several.mockResolvedValue(
      answer(
        ['bob'],
        [
          { personId: 'new1', tasks: items.slice(0, 2).map(ref) },
          { personId: 'new2', tasks: items.slice(2).map(ref) },
        ],
      ),
    );
    await render(<Harness items={items} />);
    await press('nudge');
    expect(stop).not.toHaveBeenCalled();
    await press(TestIds.bulk.nudgeWhatsApp);
    const list = screen.getByTestId('whatsapp');
    expect(JSON.parse(list.props.children as string)).toEqual([
      {
        personId: 'new1',
        name: 'Name new1',
        phoneE164: null,
        projectName: null,
        titles: ['Task a', 'Task b'],
      },
      {
        personId: 'new2',
        name: 'Name new2',
        phoneE164: null,
        projectName: home.name,
        titles: ['Task c'],
      },
    ]);
    await press('whatsapp');
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('goes straight to WhatsApp when nobody is on Karyavali yet', async () => {
    await render(<Harness items={[item('a', ['new1']), item('b', ['new1'])]} />);
    await press('nudge');
    expect(several).not.toHaveBeenCalled();
    expect(screen.getByTestId('whatsapp')).toBeOnTheScreen();
  });
});
