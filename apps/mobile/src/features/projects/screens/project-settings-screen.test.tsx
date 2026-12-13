/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { AUTOSAVE_MS, ProjectSettingsScreen } from './project-settings-screen';

const mockRouter = { push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ projectId: 'p1' }),
  useRouter: () => mockRouter,
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => {
  const { View } = require('react-native');
  return {
    ActionSheet: () => null,
    ControlledSheet: ({
      open,
      testID,
      children,
    }: {
      open: boolean;
      testID?: string;
      children: React.ReactNode;
    }) => (open ? <View testID={testID}>{children}</View> : null),
  };
});
jest.mock('@/features/import-export/components/export-sheet', () => ({ ExportSheet: () => null }));
jest.mock('@/features/templates', () => ({ SaveTemplateSheet: () => null }));
jest.mock('@/data/share-templates', () => ({
  useShareTemplates: () => ({ data: [], loading: false }),
  useShareTemplateUses: () => ({ data: [], loading: false }),
  setShareTemplateUse: jest.fn(),
}));
jest.mock('@/features/rules/data/rules', () => ({
  useRules: () => ({ data: [], loading: false, error: null }),
}));

let mockRole: 'owner' | 'member' = 'owner';
let mockMembers: { personId: string; role: string; state: string }[] = [];
let mockPersonal = false;
const mockUpdate = jest.fn();
const mockLeave = jest.fn();
const mockArchive = jest.fn();
jest.mock('@/data', () => ({
  useProject: () => ({
    data: {
      id: 'p1',
      name: 'Home setup',
      key: 'HS',
      description: null,
      color: 'green',
      avatar: null,
      ownerId: mockRole === 'owner' ? 'me' : 'amit',
      personal: mockPersonal,
      archived: false,
      memberIds: mockMembers.map((m) => m.personId),
      columns: [],
      tags: {},
      fieldDefs: {},
      defaultCompletionMode: 'any',
      createdAt: null,
    },
    loading: false,
  }),
  useProjectRole: () => ({ role: mockRole, permissions: {}, loading: false }),
  useMembers: () => ({ data: mockMembers, loading: false, error: null }),
  millis: () => null,
  updateProject: (...args: unknown[]) => mockUpdate(...args),
  leaveProject: (...args: unknown[]) => mockLeave(...args),
  archiveProject: (...args: unknown[]) => mockArchive(...args),
  unarchiveProject: jest.fn(),
}));

const me = { personId: 'me', role: 'owner', state: 'active' };
const amit = { personId: 'amit', role: 'member', state: 'active' };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockRole = 'owner';
  mockPersonal = false;
  mockMembers = [me, amit];
  useAuthStore.setState({ pid: 'me' } as never);
});
afterEach(() => jest.useRealTimers());

describe('ProjectSettingsScreen (J5)', () => {
  it('has no Save and no key field; the name saves after a pause (D14, D9)', async () => {
    await render(<ProjectSettingsScreen />);
    expect(screen.queryByText('Save')).toBeNull();
    expect(screen.queryByText('Key')).toBeNull();
    await fireEvent.changeText(screen.getByTestId(TestIds.projectSettings.nameInput), 'Flat');
    expect(mockUpdate).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(mockUpdate).toHaveBeenCalledWith('p1', { name: 'Flat' });
  });

  it('an emptied name does not save and goes back on blur, with a message', async () => {
    await render(<ProjectSettingsScreen />);
    const input = screen.getByTestId(TestIds.projectSettings.nameInput);
    await fireEvent.changeText(input, '  ');
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    await fireEvent(input, 'blur');
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(input.props.value).toBe('Home setup');
    expect(screen.getByTestId(TestIds.projectSettings.nameError)).toBeTruthy();
  });

  it('description saves on blur without waiting', async () => {
    await render(<ProjectSettingsScreen />);
    const input = screen.getByTestId(TestIds.projectSettings.descriptionInput);
    await fireEvent.changeText(input, 'Shared chores');
    await fireEvent(input, 'blur');
    expect(mockUpdate).toHaveBeenCalledWith('p1', { description: 'Shared chores' });
  });

  it('colour is one row that opens the colours; a pick saves (F-5l)', async () => {
    await render(<ProjectSettingsScreen />);
    expect(screen.queryByTestId(TestIds.projectSettings.colorSheet)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.colorRow));
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.color('blue')));
    expect(mockUpdate).toHaveBeenCalledWith('p1', { color: 'blue' });
  });

  it('explains Default completion (F-5n)', async () => {
    await render(<ProjectSettingsScreen />);
    expect(screen.getByTestId(TestIds.projectSettings.completionHelp)).toBeTruthy();
  });

  it('Owner with others: Leave asks to transfer ownership first', async () => {
    await render(<ProjectSettingsScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.leave));
    expect(screen.getByText('Choose a new owner first')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.leaveConfirm));
    expect(mockRouter.push).toHaveBeenCalledWith('/project/p1/members/transfer');
    expect(mockLeave).not.toHaveBeenCalled();
  });

  it('last member: Leave says so and offers Add member (F-7b); Archive stays separate', async () => {
    mockMembers = [me];
    await render(<ProjectSettingsScreen />);
    expect(screen.getByTestId(TestIds.projectSettings.archive)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.leave));
    expect(screen.getByText("You're the last member")).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.leaveConfirm));
    expect(mockRouter.push).toHaveBeenCalledWith('/project/p1/members?add=1');
    expect(mockLeave).not.toHaveBeenCalled();
    expect(mockArchive).not.toHaveBeenCalled();
  });

  it('Member: Leave confirms and pops to Projects; no Archive', async () => {
    mockRole = 'member';
    mockMembers = [
      { ...me, role: 'member' },
      { ...amit, personId: 'amit', role: 'owner' },
    ];
    await render(<ProjectSettingsScreen />);
    expect(screen.queryByTestId(TestIds.projectSettings.archive)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.leave));
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.leaveConfirm));
    expect(mockLeave).toHaveBeenCalledWith('p1');
    expect(mockRouter.dismissTo).toHaveBeenCalled();
  });

  it('Personal project: no Leave', async () => {
    mockPersonal = true;
    mockMembers = [me];
    await render(<ProjectSettingsScreen />);
    expect(screen.queryByTestId(TestIds.projectSettings.leave)).toBeNull();
  });

  it('Archive asks first with the destructive button', async () => {
    await render(<ProjectSettingsScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.archive));
    await fireEvent.press(screen.getByTestId(TestIds.projectSettings.archiveConfirm));
    expect(mockArchive).toHaveBeenCalledWith('p1');
  });
});
