import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { SheetProvider } from '@/components/ui/sheet';
import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { QuickAddHost } from './components/quick-add-sheet';
import { openQuickAdd, useQuickAdd } from './store';

const mockCreateTask = jest.fn((_input: unknown) => 'new-task');

jest.mock('@/data', () => {
  const actual = jest.requireActual('@/data/board');
  const dates = jest.requireActual('@/data/dates');
  const project = {
    id: 'personal_p1',
    name: 'Personal',
    key: 'ME',
    personal: true,
    columns: [
      { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
      { id: 'doing', name: 'Doing', category: 'in_progress', order: 'a1' },
      { id: 'done', name: 'Done', category: 'done', order: 'a2' },
    ],
    tags: {},
    defaultCompletionMode: 'any',
  };
  return {
    ...actual,
    ...dates,
    useProjects: () => ({ data: [project], loading: false, error: null }),
    useBoardTasks: () => ({ data: [], loading: false, error: null }),
    createTask: (input: unknown) => mockCreateTask(input),
  };
});

jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));

describe('Quick add (T2)', () => {
  beforeEach(() => {
    useQuickAdd.getState().reset();
    useAuthStore.setState({ pid: 'p1' });
    mockCreateTask.mockClear();
  });

  it('opens from openQuickAdd() and adds a task on Return, staying open', async () => {
    await render(
      <SheetProvider>
        <QuickAddHost />
      </SheetProvider>,
    );
    expect(screen.queryByTestId(TestIds.quickAdd.titleInput)).toBeNull();

    await act(async () => openQuickAdd());
    const input = screen.getByTestId(TestIds.quickAdd.titleInput);
    expect(screen.getByTestId(TestIds.quickAdd.projectChip)).toBeTruthy();

    await fireEvent.changeText(input, 'Buy milk');
    await fireEvent(input, 'submitEditing');
    expect(mockCreateTask).toHaveBeenCalledTimes(1);
    expect(mockCreateTask.mock.calls[0]?.[0]).toMatchObject({
      title: 'Buy milk',
      columnId: 'todo',
    });
    expect(screen.getByTestId(TestIds.quickAdd.counter)).toBeTruthy();
    expect(screen.getByTestId(TestIds.quickAdd.titleInput).props.value).toBe('');
    expect(useQuickAdd.getState().open).toBe(true);
  });

  it('uses the status chip inside a project', async () => {
    await render(
      <SheetProvider>
        <QuickAddHost />
      </SheetProvider>,
    );
    await act(async () => openQuickAdd({ projectId: 'personal_p1', columnId: 'doing' }));
    expect(screen.getByTestId(TestIds.quickAdd.statusChip).props.accessibilityLabel).toBe(
      'Status: Doing',
    );
  });
});
