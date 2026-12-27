/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { useAccountApprover } from './use-account-approver';

jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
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
  };
});
let mockCurrent: string | null = null;
let mockKnown = true;
let mockTasks: unknown[] = [];
const mockSave = jest.fn();
const mockListen = jest.fn();
jest.mock('@/features/notifications/data/prefs', () => ({
  usePrefs: () => ({ prefs: { approver: mockCurrent }, loading: false }),
  saveAccountApprover: (...args: unknown[]) => mockSave(...args),
}));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({
    nameOf: () => 'Ravi',
    get: () => ({ name: 'Ravi', dormant: false }),
  }),
}));
const mockProject = (id: string, over: object = {}) => ({
  id,
  name: id,
  ownerId: 'me',
  memberIds: ['me'],
  approver: null,
  ownerApprover: mockCurrent,
  archived: false,
  personal: false,
  ...over,
});
jest.mock('@/data', () => ({
  useAllProjects: () => ({
    data: [
      mockProject('Home', { memberIds: ['me', 'ravi'] }),
      mockProject('Garden'),
      mockProject('Theirs', { ownerId: 'ravi', memberIds: ['me', 'ravi', 'asha'] }),
    ],
    loading: false,
  }),
  useProjectsTasks: (ids: string[]) => {
    mockListen(ids);
    return mockTasks;
  },
  useOpenTasksKnown: () => () => mockKnown,
}));

function Harness() {
  const approver = useAccountApprover();
  return (
    <>
      {approver.row}
      {approver.callout}
      {approver.elements}
    </>
  );
}
const option = (key: string) => screen.getByTestId(TestIds.profile.approverOption(key));
const openMenu = () => fireEvent.press(screen.getByTestId(TestIds.profile.approverRow));

beforeEach(async () => {
  jest.clearAllMocks();
  mockCurrent = null;
  mockKnown = true;
  mockTasks = [];
  await act(() => useAuthStore.setState({ pid: 'me' } as never));
});

describe('Approver for everything you own (KD-94)', () => {
  it('names someone from the projects you own, at once', async () => {
    await render(<Harness />);
    expect(screen.getByTestId(TestIds.profile.approverRow)).toHaveTextContent(/No approver/);
    expect(screen.queryByTestId(TestIds.profile.approverCallout)).toBeNull();
    await openMenu();
    expect(screen.queryByTestId(TestIds.profile.approverOption('asha'))).toBeNull();
    await fireEvent.press(option('ravi'));
    expect(mockSave).toHaveBeenCalledWith('ravi');
  });

  it('says where they cannot approve, and listens to tasks only while the menu is open', async () => {
    mockCurrent = 'ravi';
    await render(<Harness />);
    expect(screen.getByTestId(TestIds.profile.approverCallout)).toHaveTextContent(
      "Ravi isn't in Garden. You approve there until you add them.",
    );
    expect(mockListen).toHaveBeenLastCalledWith([]);
    await openMenu();
    expect(mockListen).toHaveBeenLastCalledWith(['Home', 'Garden']);
    await fireEvent.press(option('none'));
    expect(mockSave).toHaveBeenCalledWith(null);
  });

  it('asks before waiting tasks become done', async () => {
    mockCurrent = 'ravi';
    const waiting = {
      statusCategory: 'open',
      assigneeIds: ['asha'],
      completion: { mode: 'any', doneBy: { asha: 1 } },
    };
    mockTasks = [
      { ...waiting, projectId: 'Home' },
      { ...waiting, projectId: 'Garden' },
      { ...waiting, projectId: 'Garden', approver: 'me' },
    ];
    await render(<Harness />);
    await openMenu();
    await fireEvent.press(option('none'));
    expect(mockSave).not.toHaveBeenCalled();
    expect(screen.getByText(/2 tasks are waiting for approval/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.approval.removeConfirm));
    expect(mockSave).toHaveBeenCalledWith(null);
  });

  it('asks without a number while the tasks are not known yet', async () => {
    mockCurrent = 'ravi';
    mockKnown = false;
    await render(<Harness />);
    await openMenu();
    await fireEvent.press(option('none'));
    expect(mockSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Tasks that are waiting for approval will be/)).toBeTruthy();
  });
});
