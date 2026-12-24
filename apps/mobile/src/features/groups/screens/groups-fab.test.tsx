/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { GroupScreen } from './group-screen';
import { GroupsScreen } from './groups-screen';

const mockPresent = jest.fn();
const mockHeaderRight = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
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
jest.mock('@/features/tasks/components/option-menu', () => ({ OptionMenu: () => null }));
jest.mock('@/components/ui/sheet', () => ({
  Sheet: () => null,
  SheetView: () => null,
}));
jest.mock('@/features/members/components/people-picker', () => {
  const R = require('react');
  return {
    PeoplePicker: R.forwardRef((_: unknown, ref: unknown) => {
      R.useImperativeHandle(ref, () => ({ present: mockPresent, dismiss: jest.fn() }));
      return null;
    }),
  };
});
jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('@/features/members/data/invites', () => ({ resolvePeople: jest.fn() }));
jest.mock('../data/group-actions', () => ({
  addPickedToGroup: jest.fn(),
  createGroupFromPicked: jest.fn(),
}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ get: (id: string) => ({ name: id.toUpperCase() }) }),
}));
const mockGroups: {
  data: { id: string; name: string; memberPersonIds: string[] }[];
  loading: boolean;
} = { data: [], loading: false };
jest.mock('@/data/groups', () => ({
  useGroups: () => mockGroups,
  deleteGroup: jest.fn(),
  renameGroupDoc: jest.fn(),
  removePersonFromGroup: jest.fn(),
  addPeopleToGroup: jest.fn(),
  createGroup: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockGroups.data = [];
  mockGroups.loading = false;
});

describe('P9 Groups: "New group" is the floating "+" (KD-30)', () => {
  it('opens the people picker in Group mode, with nothing in the header', async () => {
    mockGroups.data = [{ id: 'g1', name: 'Family', memberPersonIds: ['a'] }];
    await render(<GroupsScreen />);
    expect(mockHeaderRight).toHaveBeenLastCalledWith(undefined);
    const fab = screen.getByRole('button', { name: 'New group' });
    expect(fab.props.testID).toBe(TestIds.groups.new);
    expect(fab.props.className).toContain('absolute');
    await fireEvent.press(fab);
    expect(mockPresent).toHaveBeenCalledWith(expect.objectContaining({ mode: 'group' }));
  });

  it('while empty, the empty-state button is the only one', async () => {
    await render(<GroupsScreen />);
    expect(screen.getByTestId(TestIds.groups.emptyNew)).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.groups.new, { includeHiddenElements: true })).toBeNull();
  });

  it('keeps the floating "+" while the groups load', async () => {
    mockGroups.loading = true;
    await render(<GroupsScreen />);
    expect(screen.getByTestId(TestIds.groups.new)).toBeOnTheScreen();
  });
});

describe('P10 Group: "Add people" is the floating "+" (KD-30)', () => {
  it('adds people from the floating "+", with nothing in the header', async () => {
    mockGroups.data = [{ id: 'g1', name: 'Family', memberPersonIds: ['a', 'b'] }];
    await render(<GroupScreen groupId="g1" />);
    expect(mockHeaderRight).toHaveBeenLastCalledWith(undefined);
    const fab = screen.getByRole('button', { name: 'Add people' });
    expect(fab.props.testID).toBe(TestIds.groups.addPeople);
    await fireEvent.press(fab);
    expect(mockPresent).toHaveBeenCalledWith(expect.objectContaining({ mode: 'group' }));
  });

  it('an empty group has its "Add people" row instead of the floating "+"', async () => {
    mockGroups.data = [{ id: 'g1', name: 'Family', memberPersonIds: [] }];
    await render(<GroupScreen groupId="g1" />);
    expect(screen.getByTestId(TestIds.groups.emptyPeople)).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Add people' })).toHaveLength(1);
    expect(
      screen.queryByTestId(TestIds.groups.addPeople, { includeHiddenElements: true }),
    ).toBeNull();
  });
});
