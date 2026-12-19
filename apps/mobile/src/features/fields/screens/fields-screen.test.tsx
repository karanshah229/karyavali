/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { FieldsScreen } from './fields-screen';

const mockHeaderRight = jest.fn();
const mockEditTarget = jest.fn();
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ projectId: 'p1' }),
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true }),
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: unknown } }) => {
      mockHeaderRight(options?.headerRight);
      return null;
    },
  },
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => ({ ActionSheet: () => null }));
jest.mock('@/components/ui/sheet', () => ({ runAfterSheetsClose: (fn: () => void) => fn() }));
jest.mock('../components/edit-field-sheet', () => ({
  EditFieldSheet: ({ target }: { target: unknown }) => {
    mockEditTarget(target);
    return null;
  },
}));
jest.mock('../data/fields', () => ({ moveField: jest.fn(), removeField: jest.fn() }));
jest.mock('@/features/rules/data/rules', () => ({ useRules: () => ({ data: [] }) }));
const def = (name: string, order: string) => ({
  name,
  type: 'text',
  options: [],
  order,
  createdAt: null,
  deletedAt: null,
});
let mockDefs: Record<string, ReturnType<typeof def>> = {};
let mockArchived = false;
jest.mock('@/data', () => ({
  useBoardTasks: () => ({ data: [] }),
  useArchivedTasks: () => ({ data: [] }),
  useProject: () => ({
    data: { id: 'p1', name: 'Home', ownerId: 'me', archived: mockArchived, fieldDefs: mockDefs },
    loading: false,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  mockDefs = {};
  mockArchived = false;
});

describe('J18 Fields: "Add field" is the floating "+" (KD-30)', () => {
  it('opens a new field from the floating "+"; the header has no "+"', async () => {
    mockDefs = { f1: def('Room', 'a0') };
    await render(<FieldsScreen />);
    expect(mockHeaderRight).toHaveBeenLastCalledWith(undefined);
    const fab = screen.getByTestId(TestIds.fields.add);
    expect(fab.props.accessibilityLabel).toBe('Add field');
    expect(fab.props.className).toContain('absolute');
    // The "+" row after the list stays (F-5s), as "Add task" stays at the end of a column.
    expect(screen.getByTestId(TestIds.fields.addRow)).toBeOnTheScreen();
    await fireEvent.press(fab);
    expect(mockEditTarget).toHaveBeenLastCalledWith({ fieldId: null });
  });

  it('while empty, screen readers hear the empty-state button only', async () => {
    await render(<FieldsScreen />);
    expect(screen.getByTestId(TestIds.fields.emptyAdd)).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.fields.add)).toBeNull();
    expect(screen.getByTestId(TestIds.fields.add, { includeHiddenElements: true })).toBeTruthy();
  });

  it('has no floating "+" at the limit of 10 fields or in an archived project', async () => {
    mockDefs = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`f${i}`, def(`F${i}`, `a${i}`)]),
    );
    const { unmount } = await render(<FieldsScreen />);
    expect(screen.queryByTestId(TestIds.fields.add, { includeHiddenElements: true })).toBeNull();
    await unmount();

    mockDefs = { f1: def('Room', 'a0') };
    mockArchived = true;
    await render(<FieldsScreen />);
    expect(screen.queryByTestId(TestIds.fields.add, { includeHiddenElements: true })).toBeNull();
  });
});
