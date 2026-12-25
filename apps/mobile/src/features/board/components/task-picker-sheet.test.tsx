import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { TaskPickerSheet } from './task-picker-sheet';

const mockHome = makeProject();
const mockClub = makeProject({ id: 'club', name: 'Book club', key: 'BC' });
const mockTask = makeTask({ id: 't1', projectId: 'club', title: 'Pick a book' });
const mockUseSearchCorpus = jest.fn(({ enabled }: { enabled: boolean }) => ({
  projects: [mockHome, mockClub],
  tasks: enabled ? [mockTask] : [],
  loading: false,
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('./linked-warning', () => ({
  useLinkedWarning: () => ({ confirm: (_p: unknown, fn: () => void) => fn(), element: null }),
}));
jest.mock('@/features/tasks/stores/recent-tasks', () => ({
  useRecentTasks: (pick: (s: unknown) => unknown) =>
    pick({ recent: [{ projectId: 'club', taskId: 't1' }] }),
}));
jest.mock('@/data', () => ({
  useSearchCorpus: (o: { enabled: boolean }) => mockUseSearchCorpus(o),
  useMyOpenTasks: () => ({ data: [] }),
  useProjectCards: () => ({ data: [] }),
  taskDueMs: () => null,
}));

const sheet = (open: boolean) => (
  <TaskPickerSheet open={open} project={mockHome} holderTasks={[]} onClose={jest.fn()} />
);
const enabledNow = () => mockUseSearchCorpus.mock.calls.at(-1)?.[0].enabled;

describe('TaskPickerSheet', () => {
  it("reads every project's tasks only once it is opened (KD-59)", async () => {
    const { rerender } = await render(sheet(false));
    expect(mockUseSearchCorpus.mock.calls.every(([o]) => !o.enabled)).toBe(true);

    await rerender(sheet(true));
    expect(enabledNow()).toBe(true);
    expect(screen.getByTestId(TestIds.taskPicker.sheet)).toBeOnTheScreen();

    // Still there while it slides away.
    await rerender(sheet(false));
    expect(enabledNow()).toBe(true);
  });
});
