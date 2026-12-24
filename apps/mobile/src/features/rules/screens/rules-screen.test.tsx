/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { makeProject } from '@/features/tasks/__fixtures__/tasks';

import { RulesScreen } from './rules-screen';
import { toggleRule, type RuleView } from '../data/rules';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ projectId: 'p1' }),
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(() => Promise.resolve()) }));
let mockRole: 'owner' | 'member' = 'owner';
let mockProject: unknown = null;
jest.mock('@/data', () => ({
  useProject: () => ({ data: mockProject, loading: false }),
  useProjectRole: () => ({ role: mockRole, loading: false }),
}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ get: () => ({ name: 'Amit' }) }),
}));
const mockRules: RuleView[] = [];
let mockLoading = false;
jest.mock('../data/rules', () => ({
  useRules: () => ({ data: mockRules, loading: mockLoading, error: null }),
  toggleRule: jest.fn(() => true),
  moveRuleTo: jest.fn(),
  deleteRule: jest.fn(),
}));

const rule = (patch: Partial<RuleView>): RuleView =>
  ({
    id: 'r1',
    name: 'Tidy up',
    enabled: true,
    order: 'a0',
    trigger: { type: 'completed' },
    conditions: [],
    actions: [{ kind: 'archive' }],
    state: 'active',
    pausedReason: null,
    createdAt: null,
    updatedAt: null,
    lastModifiedBy: 'me',
    pending: false,
    fromCache: false,
    ...patch,
  }) as RuleView;

describe('J20 Rules (12B.8)', () => {
  beforeEach(() => {
    mockProject = makeProject({ id: 'p1', name: 'Home' });
    mockRules.length = 0;
    mockLoading = false;
    mockRole = 'owner';
    mockPush.mockClear();
  });

  it('shows the empty state with examples for the Owner', async () => {
    await render(<RulesScreen />);
    expect(screen.getByTestId(TestIds.rules.emptyTitle)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.rules.example('urgent-due')));
    expect(mockPush).toHaveBeenCalledWith('/project/p1/rules/new?example=urgent-due');
  });

  it('lists rules as sentences with a switch and the paused reason', async () => {
    mockRules.push(
      rule({}),
      rule({
        id: 'r2',
        name: 'Handoff',
        state: 'paused',
        pausedReason: { code: 'status_deleted', label: 'Review' },
      }),
    );
    await render(<RulesScreen />);
    expect(screen.getAllByText('When a task is completed, archive the task.')).toHaveLength(2);
    expect(screen.getByText('Paused: the status Review was deleted')).toBeTruthy();
    await fireEvent(screen.getByTestId(TestIds.rules.toggle('r1')), 'checkedChange', false);
    expect(toggleRule).toHaveBeenCalled();
  });

  it('while empty, the empty-state button is the only "Add rule" (KD-30)', async () => {
    await render(<RulesScreen />);
    expect(screen.getAllByRole('button', { name: 'Add rule' })).toEqual([
      screen.getByTestId(TestIds.rules.emptyAdd),
    ]);
    expect(screen.queryByTestId(TestIds.rules.add, { includeHiddenElements: true })).toBeNull();
  });

  it('keeps the floating "+" while the rules load', async () => {
    mockLoading = true;
    await render(<RulesScreen />);
    expect(screen.getByTestId(TestIds.rules.skeleton)).toBeTruthy();
    expect(screen.getByTestId(TestIds.rules.add)).toBeTruthy();
  });

  it('keeps the floating "+" with rules and opens a new rule', async () => {
    mockRules.push(rule({}));
    await render(<RulesScreen />);
    const fab = screen.getByTestId(TestIds.rules.add);
    expect(fab.props.className).toContain('absolute');
    await fireEvent.press(fab);
    expect(mockPush).toHaveBeenCalledWith('/project/p1/rules/new');
  });

  it('gives Members a read-only list (decisions-log M4 #1)', async () => {
    mockRole = 'member';
    mockRules.push(rule({}));
    await render(<RulesScreen />);
    expect(screen.getByTestId(TestIds.rules.readOnlyNote)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.rules.toggle('r1'))).toBeNull();
    expect(screen.queryByTestId(TestIds.rules.addRow)).toBeNull();
    expect(screen.queryByTestId(TestIds.rules.add, { includeHiddenElements: true })).toBeNull();
  });
});
