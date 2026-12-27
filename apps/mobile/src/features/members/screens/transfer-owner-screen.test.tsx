/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { TransferOwnerScreen } from './transfer-owner-screen';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ projectId: 'p1' }),
  useRouter: () => ({ back: jest.fn() }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => true }));
jest.mock('../hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({
    nameOf: () => 'Amit',
    get: () => ({ name: 'Amit', avatarUrl: null }),
  }),
}));
let mockProject: object = {};
jest.mock('@/data', () => ({
  useProject: () => ({ data: mockProject }),
  useMembers: () => ({
    data: [
      { personId: 'me', role: 'owner', state: 'active' },
      { personId: 'amit', role: 'member', state: 'active' },
    ],
    loading: false,
  }),
  transferOwnership: jest.fn(),
  callableErrorCode: jest.fn(),
}));

const note = "Amit's account decides who approves then.";

describe('TransferOwnerScreen', () => {
  it.each([
    ['says so when the approver comes from your account (KD-94)', { ownerApprover: 'raj' }, true],
    ['not when the project has its own', { ownerApprover: 'raj', approver: 'amit' }, false],
    ['not without an approver', {}, false],
  ])('%s', async (_name, project, shown) => {
    mockProject = project;
    await act(() => useAuthStore.setState({ pid: 'me' } as never));
    await render(<TransferOwnerScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.members.transferRow('amit')));
    expect(screen.getByTestId(TestIds.members.transferConfirm)).toBeTruthy();
    expect(screen.queryByText(note, { exact: false }) !== null).toBe(shown);
  });
});
