/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { TagsScreen } from './tags-screen';

let mockTags: Record<string, { name: string; color: string }> = {};
let mockOwner = 'me';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ projectId: 'p1' }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => ({
  ActionSheet: () => null,
  ControlledSheet: () => null,
}));
jest.mock('@/components/ui/sheet', () => ({
  runAfterSheetsClose: (fn: () => void) => fn(),
  SheetTextInput: () => null,
}));
jest.mock('@/features/rules/data/rules', () => ({ useRules: () => ({ data: [] }) }));
jest.mock('@/data', () => ({
  createTag: jest.fn(),
  deleteTag: jest.fn(),
  updateTag: jest.fn(),
  useBoardTasks: () => ({ data: [], loading: false, error: null }),
  useProject: () => ({
    data: { id: 'p1', ownerId: mockOwner, archived: false, tags: mockTags, columns: [] },
    loading: false,
  }),
}));

beforeEach(() => {
  useAuthStore.setState({ pid: 'me' });
  mockTags = {};
  mockOwner = 'me';
});

/** F-5s: the same add controls as J18 Fields. */
describe('TagsScreen (J8) add controls', () => {
  it('shows the floating "+" and the empty-state button when there are no tags', async () => {
    await render(<TagsScreen />);
    // As J18: the floating "+" is hidden from screen readers while the empty state offers the button.
    expect(screen.getByTestId(TestIds.tags.add, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId(TestIds.tags.emptyAdd)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.tags.newTag)).toBeNull();
  });

  it('shows the floating "+" and the "+" row after the list, nothing in the header', async () => {
    mockTags = { t1: { name: 'garden', color: 'green' } };
    await render(<TagsScreen />);
    // KD-30: the floating "+" (bottom-right, brand primary), not a header icon.
    const fab = screen.getByTestId(TestIds.tags.add);
    expect(fab.props.accessibilityLabel).toBe('New tag');
    expect(fab.props.className).toContain('absolute');
    expect(fab.props.className).toContain('bg-primary');
    expect(screen.getByTestId(TestIds.tags.newTag)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.tags.emptyAdd)).toBeNull();
  });

  it('hides the add controls from people who cannot edit tags', async () => {
    mockOwner = 'someone-else';
    await render(<TagsScreen />);
    expect(screen.queryByTestId(TestIds.tags.add, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId(TestIds.tags.emptyAdd)).toBeNull();
  });
});
