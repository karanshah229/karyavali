/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { MembersScreen } from './members-screen';

const mockRouter = { push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() };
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
  const { Pressable, Text, View } = require('react-native');
  return {
    ActionSheet: ({
      open,
      actions,
      testID,
    }: {
      open: boolean;
      testID?: string;
      actions: { key: string; label: string; testID?: string; onPress(): void }[];
    }) =>
      open ? (
        <View testID={testID}>
          {actions.map((a) => (
            <Pressable accessibilityRole="button" key={a.key} testID={a.testID} onPress={a.onPress}>
              <Text>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null,
  };
});
jest.mock('../components/people-picker', () => ({ PeoplePicker: () => null }));
jest.mock('../data/invites', () => ({ shareInvite: jest.fn(), resolvePeople: jest.fn() }));
let mockLateName: string | null = null;
jest.mock('@/data/people', () => ({
  usePublicPeople: () => ({
    ...(mockLateName
      ? {
          idle: {
            personId: 'idle',
            state: 'active',
            displayName: mockLateName,
            avatarUrl: null,
            phoneMasked: 'i',
          },
        }
      : {}),
    amit: {
      personId: 'amit',
      state: 'active',
      displayName: 'Amit',
      avatarUrl: null,
      phoneMasked: 'm',
    },
    raj: {
      personId: 'raj',
      state: 'dormant',
      displayName: 'Rajesh',
      avatarUrl: null,
      phoneMasked: 'r',
    },
    x: { personId: 'x', state: 'active', displayName: 'Xena', avatarUrl: null, phoneMasked: 'x' },
  }),
}));
jest.mock('@/features/contacts/hooks/use-people', () => ({ usePeopleRows: () => [] }));
const mockUseRules = jest.fn((projectId: string | null) => ({
  data: projectId
    ? [
        {
          trigger: { type: 'created' },
          conditions: [],
          actions: [{ kind: 'assign', value: 'amit' }],
        },
        {
          trigger: { type: 'completed' },
          conditions: [{ kind: 'assignee', value: 'amit' }],
          actions: [],
        },
        {
          trigger: { type: 'created' },
          conditions: [],
          actions: [{ kind: 'assign', value: 'raj' }],
        },
      ]
    : [],
  loading: false,
  error: null,
}));
jest.mock('@/features/rules/data/rules', () => ({
  useRules: (projectId: string | null) => mockUseRules(projectId),
}));

let mockRole: 'owner' | 'member' = 'owner';
let mockOnlyMe = false;
let mockCard: { taskAccessIds: string[]; taskPeopleIds?: string[] };
const mockRemove = jest.fn();
const mockLeave = jest.fn();
const mockSetRole = jest.fn();
jest.mock('@/data', () => {
  const list = (data: unknown[]) => ({ data, loading: false, error: null });
  return {
    useProject: () => ({
      data: { id: 'p1', name: 'Home setup', ownerId: 'me', personal: false, memberIds: [] },
      loading: false,
      missing: false,
      error: null,
    }),
    useProjectRole: () => ({ role: mockRole, permissions: {}, loading: false }),
    useMembers: () =>
      list(
        [
          { personId: 'me', role: mockRole, state: 'active', pending: false },
          { personId: 'raj', role: 'member', state: 'pending', pending: false },
          {
            personId: 'amit',
            role: mockRole === 'owner' ? 'member' : 'owner',
            state: 'active',
            pending: false,
          },
        ].slice(0, mockOnlyMe ? 1 : 3),
      ),
    useProjectCard: () => ({ data: mockCard, loading: false }),
    useBoardTasks: () => list([{ assigneeIds: ['amit', 'x'] }, { assigneeIds: ['amit'] }]),
    useProjectHistory: () =>
      list([
        {
          id: 'e1',
          type: 'member_left',
          actorId: 'amit',
          old: null,
          new: null,
          meta: { personId: 'amit' },
        },
      ]),
    useMemberOps: (sel: (s: { ops: object }) => unknown) => sel({ ops: {} }),
    useWriteErrors: Object.assign(
      (sel: (s: { errors: unknown[] }) => unknown) => sel({ errors: [] }),
      {
        getState: () => ({ dismiss: jest.fn() }),
      },
    ),
    opsByPerson: () => new Map(),
    addMembers: jest.fn(),
    archiveProject: jest.fn(),
    leaveProject: (...args: unknown[]) => mockLeave(...args),
    removeMember: (...args: unknown[]) => mockRemove(...args),
    setMemberRole: (...args: unknown[]) => mockSetRole(...args),
    retryMemberOp: jest.fn(),
    runMemberCall: jest.fn(),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockOnlyMe = false;
  mockLateName = null;
  mockCard = { taskAccessIds: ['x'] };
  useAuthStore.setState({ pid: 'me', profile: { displayName: 'Karan', avatarUrl: null } as never });
});

describe('MembersScreen (J12)', () => {
  it('Owner: rows, task-only section, role change and Remove and unassign', async () => {
    mockRole = 'owner';
    await render(<MembersScreen />);
    // KD-30: "Add people" is the floating "+", bottom-right in brand primary.
    const add = screen.getByRole('button', { name: 'Add people' });
    expect(add.props.testID).toBe(TestIds.members.add);
    expect(add.props.className).toContain('absolute');
    expect(add.props.className).toContain('bg-primary');
    expect(
      within(screen.getByTestId(TestIds.members.row('raj'))).getByText('Pending'),
    ).toBeTruthy();
    expect(screen.getByTestId(TestIds.members.section('task-only'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.members.row('x'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.members.transfer)).toBeTruthy();
    expect(screen.getByTestId(TestIds.memberHistory.entry('e1'))).toHaveTextContent(
      'Amit left the project',
    );

    await fireEvent.press(screen.getByTestId(TestIds.members.row('amit')));
    await fireEvent.press(screen.getByTestId(TestIds.members.menuRole('viewer')));
    expect(mockSetRole).toHaveBeenCalledWith('p1', 'amit', 'viewer');

    await fireEvent.press(screen.getByTestId(TestIds.members.row('amit')));
    await fireEvent.press(screen.getByTestId(TestIds.members.menuRemove));
    expect(
      screen.getByText(
        "Amit stays assigned to 2 tasks and can still see those. 2 rules assign Amit. They'll be paused.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.members.removeUnassign));
    expect(mockRemove).toHaveBeenCalledWith('p1', 'amit', true);
  });

  it('KD-103: own tasks only, with or without a task; the Owner removes them', async () => {
    mockRole = 'owner';
    mockCard = { taskAccessIds: ['x'], taskPeopleIds: ['x', 'idle'] };
    await render(<MembersScreen />);
    const section = within(screen.getByTestId(TestIds.members.section('task-only')));
    expect(section.getByText('Own tasks only · 2')).toBeTruthy();
    expect(
      within(screen.getByTestId(TestIds.members.row('idle'))).getByText(/No tasks right now/),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId(TestIds.members.row('idle')));
    expect(screen.queryByTestId(TestIds.members.menuShowTasks)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.members.menuRemove));
    expect(screen.getByText(/won't see this project anymore\./)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.members.removeUnassign)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.members.removeConfirm));
    expect(mockRemove).toHaveBeenLastCalledWith('p1', 'idle', false);

    // With a task: asks whether to unassign too, as for a Member.
    await fireEvent.press(screen.getByTestId(TestIds.members.row('x')));
    await fireEvent.press(screen.getByTestId(TestIds.members.menuRemove));
    await fireEvent.press(screen.getByTestId(TestIds.members.removeUnassign));
    expect(mockRemove).toHaveBeenLastCalledWith('p1', 'x', true);
  });

  it('KD-103: a name that arrives after the tap is in the question', async () => {
    mockRole = 'owner';
    mockCard = { taskAccessIds: [], taskPeopleIds: ['idle'] };
    const view = await render(<MembersScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.members.row('idle')));
    await fireEvent.press(screen.getByTestId(TestIds.members.menuRemove));
    expect(screen.queryByText('Remove Neha from Home setup?')).toBeNull();
    mockLateName = 'Neha';
    await view.rerender(<MembersScreen />);
    expect(screen.getByText('Remove Neha from Home setup?')).toBeTruthy();
  });

  it('KD-103: removed but still assigned says so; a Member can’t remove anyone', async () => {
    mockRole = 'member';
    mockCard = { taskAccessIds: ['x'], taskPeopleIds: ['idle'] };
    await render(<MembersScreen />);
    expect(
      within(screen.getByTestId(TestIds.members.row('x'))).getByText(
        /No longer in the project · 1 task/,
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.members.row('idle')));
    expect(screen.queryByTestId(TestIds.members.menu)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.members.row('x')));
    expect(screen.queryByTestId(TestIds.members.menuRemove)).toBeNull();
  });

  it('Owner with others: Transfer ownership, no Leave (it lives in Project settings, F-5o)', async () => {
    mockRole = 'owner';
    await render(<MembersScreen />);
    expect(screen.getByTestId(TestIds.members.transfer)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.members.leave)).toBeNull();
  });

  it('Member: no Add, no Transfer, no Leave, and your own row has no menu', async () => {
    mockRole = 'member';
    await render(<MembersScreen />);
    expect(screen.queryByTestId(TestIds.members.add)).toBeNull();
    expect(screen.queryByTestId(TestIds.members.transfer)).toBeNull();
    expect(screen.queryByTestId(TestIds.members.leave)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.members.row('me')));
    expect(screen.queryByTestId(TestIds.members.menu)).toBeNull();
    expect(mockLeave).not.toHaveBeenCalled();
  });
  it('your row is labelled You but its avatar shows your initials, not "Y"', async () => {
    mockRole = 'owner';
    await render(<MembersScreen />);
    const row = within(screen.getByTestId(TestIds.members.row('me')));
    expect(row.getByText('You')).toBeTruthy();
    expect(row.getByText('K', { includeHiddenElements: true })).toBeTruthy();
    expect(row.queryByText('Y', { includeHiddenElements: true })).toBeNull();
  });

  it('only you: the hint row is the one add control, without the floating "+" (KD-30, 12.10)', async () => {
    mockRole = 'owner';
    mockOnlyMe = true;
    await render(<MembersScreen />);
    expect(screen.getByTestId(TestIds.members.onlyYouHint)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.members.add, { includeHiddenElements: true })).toBeNull();
    expect(
      screen.getAllByRole('button', { name: 'Add people to share this project.' }),
    ).toHaveLength(1);
  });
});
