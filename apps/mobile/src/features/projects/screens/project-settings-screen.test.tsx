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
type MockAction = {
  key: string;
  label: string;
  checked?: boolean;
  testID?: string;
  onPress(): void;
};
jest.mock('@/components/ui/action-sheet', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    // Open menus list their rows (title, then each action) so tests can pick one.
    ActionSheet: ({
      open,
      onClose,
      title,
      testID,
      actions,
      sections,
    }: {
      open: boolean;
      onClose(): void;
      title?: string;
      testID?: string;
      actions?: MockAction[];
      sections?: { title?: string; actions: MockAction[] }[];
    }) =>
      open ? (
        <View testID={testID}>
          <Text>{title}</Text>
          {(sections ?? [{ actions: actions ?? [] }]).flatMap((g) =>
            g.actions.map((a) => (
              <Pressable
                key={a.key}
                testID={a.testID}
                role="radio"
                accessibilityState={{ checked: !!a.checked }}
                onPress={() => {
                  onClose();
                  a.onPress();
                }}
              >
                <Text>{a.label}</Text>
              </Pressable>
            )),
          )}
        </View>
      ) : null,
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
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({
    nameOf: (id: string) => ({ me: 'Karan', amit: 'Amit' })[id] ?? 'Someone',
  }),
}));
jest.mock('@/features/rules/data/rules', () => ({
  useRules: () => ({ data: [], loading: false, error: null }),
}));

let mockRole: 'owner' | 'member' = 'owner';
let mockMembers: { personId: string; role: string; state: string }[] = [];
let mockPersonal = false;
let mockDefaultAssignee: string | null = null;
let mockApprover: string | null = null;
let mockOwnerApprover: string | null = null;
let mockTasks: unknown[] = [];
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
      defaultAssignee: mockDefaultAssignee,
      approver: mockApprover,
      ownerApprover: mockOwnerApprover,
      createdAt: null,
    },
    loading: false,
  }),
  useProjectRole: () => ({ role: mockRole, permissions: {}, loading: false }),
  useMembers: () => ({ data: mockMembers, loading: false, error: null }),
  useBoardTasks: () => ({ data: mockTasks, loading: false, error: null }),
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
  mockDefaultAssignee = null;
  mockApprover = null;
  mockOwnerApprover = null;
  mockTasks = [];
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

  it('Default assignee: None at first; the menu offers who and saves the pick (KD-41)', async () => {
    await render(<ProjectSettingsScreen />);
    const row = screen.getByTestId(TestIds.memberEntry.settingsDefaultAssignee);
    expect(row).toHaveTextContent(/Default assignee.*None/);
    await fireEvent.press(row);
    const sheet = screen.getByTestId(TestIds.memberEntry.settingsAssigneeSheet);
    expect(sheet).toHaveTextContent(/None.*Whoever creates the task.*You.*Amit/);
    expect(
      screen.getByTestId(TestIds.memberEntry.settingsAssigneeOption('none')).props
        .accessibilityState,
    ).toEqual({ checked: true });
    await fireEvent.press(screen.getByTestId(TestIds.memberEntry.settingsAssigneeOption('amit')));
    expect(mockUpdate).toHaveBeenCalledWith('p1', { defaultAssignee: 'amit' });
  });

  it('Approver: the Owner names one of the people (KD-94)', async () => {
    await render(<ProjectSettingsScreen />);
    const row = screen.getByTestId(TestIds.memberEntry.settingsApprover);
    expect(row).toHaveTextContent(/Approver.*No approver/);
    await fireEvent.press(row);
    await fireEvent.press(screen.getByTestId(TestIds.memberEntry.settingsApproverOption('amit')));
    expect(mockUpdate).toHaveBeenCalledWith('p1', { approver: 'amit' });
  });

  it('No approver asks first when tasks wait for approval (KD-94)', async () => {
    mockApprover = 'amit';
    mockTasks = [
      {
        statusCategory: 'open',
        assigneeIds: ['me'],
        completion: { mode: 'any', doneBy: { me: 1 } },
      },
    ];
    await render(<ProjectSettingsScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.memberEntry.settingsApprover));
    await fireEvent.press(screen.getByTestId(TestIds.memberEntry.settingsApproverOption('none')));
    await act(() => jest.advanceTimersByTime(2000));
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(screen.getByText(/1 task is waiting for approval/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.approval.removeConfirm));
    expect(mockUpdate).toHaveBeenCalledWith('p1', { approver: 'none' });
  });

  it('Same as my account: the row says who that is, and No approver wins over it (KD-94)', async () => {
    mockOwnerApprover = 'amit';
    const view = await render(<ProjectSettingsScreen />);
    const row = () => screen.getByTestId(TestIds.memberEntry.settingsApprover);
    expect(row()).toHaveTextContent(/Amit/);
    expect(row()).toHaveTextContent(/From your account/);
    await fireEvent.press(row());
    const option = (key: string) =>
      screen.getByTestId(TestIds.memberEntry.settingsApproverOption(key));
    expect(option('inherit')).toBeChecked();
    await fireEvent.press(option('none'));
    expect(mockUpdate).toHaveBeenCalledWith('p1', { approver: 'none' });
    mockApprover = 'none';
    await view.rerender(<ProjectSettingsScreen />);
    expect(row()).toHaveTextContent(/No approver/);
    expect(row()).not.toHaveTextContent(/From your account/);
    await fireEvent.press(row());
    await fireEvent.press(option('inherit'));
    expect(mockUpdate).toHaveBeenCalledWith('p1', { approver: null });
  });

  it('Approver is for the Owner only', async () => {
    mockRole = 'member';
    await render(<ProjectSettingsScreen />);
    expect(screen.queryByTestId(TestIds.memberEntry.settingsApprover)).toBeNull();
  });

  it('Default assignee shows the choice; someone who left reads as None (KD-41)', async () => {
    mockDefaultAssignee = 'creator';
    const view = await render(<ProjectSettingsScreen />);
    expect(screen.getByTestId(TestIds.memberEntry.settingsDefaultAssignee)).toHaveTextContent(
      /Whoever creates the task/,
    );
    mockDefaultAssignee = 'amit';
    await view.rerender(<ProjectSettingsScreen />);
    expect(screen.getByTestId(TestIds.memberEntry.settingsDefaultAssignee)).toHaveTextContent(
      /Amit/,
    );
    mockDefaultAssignee = 'gone';
    await view.rerender(<ProjectSettingsScreen />);
    expect(screen.getByTestId(TestIds.memberEntry.settingsDefaultAssignee)).toHaveTextContent(
      /None/,
    );
    await fireEvent.press(screen.getByTestId(TestIds.memberEntry.settingsDefaultAssignee));
    await fireEvent.press(screen.getByTestId(TestIds.memberEntry.settingsAssigneeOption('none')));
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('Default assignee: Owner only, and not in Personal (KD-41)', async () => {
    mockRole = 'member';
    const view = await render(<ProjectSettingsScreen />);
    expect(screen.queryByTestId(TestIds.memberEntry.settingsDefaultAssignee)).toBeNull();
    mockRole = 'owner';
    mockPersonal = true;
    mockMembers = [me];
    await view.rerender(<ProjectSettingsScreen />);
    expect(screen.queryByTestId(TestIds.memberEntry.settingsDefaultAssignee)).toBeNull();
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
