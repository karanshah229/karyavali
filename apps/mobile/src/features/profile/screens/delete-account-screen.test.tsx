/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as React from 'react';

import type { DeleteAccountPlan } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';

import { DeleteAccountScreen } from './delete-account-screen';

const T = TestIds.deleteAccount;
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: () => null },
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
const mockToast = jest.fn();
jest.mock('@/components/ui/toast', () => ({ toast: (m: string) => mockToast(m) }));
let mockOnline = true;
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => mockOnline }));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ get: (id: string) => ({ name: id === 'bob' ? 'Bob' : 'Someone' }) }),
}));
const mockSignOut = jest.fn(() => Promise.resolve());
jest.mock('@/features/session/firebase-session', () => ({
  signOutAndClear: () => mockSignOut(),
}));
const mockPreview = jest.fn<Promise<DeleteAccountPlan>, []>();
const mockDelete = jest.fn<Promise<void>, []>();
jest.mock('../data/delete-account', () => {
  class DeleteAccountError extends Error {
    kind: string;
    constructor(mockKind: string) {
      super(mockKind);
      this.kind = mockKind;
    }
  }
  return {
    DeleteAccountError,
    previewAccountDeletion: () => mockPreview(),
    deleteAccountNow: () => mockDelete(),
  };
});

const plan: DeleteAccountPlan = {
  deleteProjects: [
    { projectId: 'personal_me', name: 'Personal', personal: true },
    { projectId: 'solo', name: 'Diary', personal: false },
  ],
  handOver: [{ projectId: 'home', name: 'Home', personal: false, toPersonId: 'bob' }],
  leaveProjects: [{ projectId: 'work', name: 'Work', personal: false }],
  assignedTaskCount: 3,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  mockPreview.mockResolvedValue(plan);
  mockDelete.mockResolvedValue();
});

describe('P17 Delete account (KD-36)', () => {
  it('shows what happens to each project and what stays', async () => {
    await render(<DeleteAccountScreen />);
    await screen.findByText('Diary');
    expect(screen.getByText('Personal')).toBeTruthy();
    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.getByText('Work')).toBeTruthy();
    expect(screen.getByText(/You are taken off 3 tasks\./)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(T.export));
    expect(mockPush).toHaveBeenCalledWith('/profile/export?scope=all');
  });

  it('deletes only after the word is typed, then signs out', async () => {
    await render(<DeleteAccountScreen />);
    await screen.findByText('Diary');
    await fireEvent.press(screen.getByTestId(T.continue));
    const confirm = screen.getByTestId(T.confirm);
    expect(confirm.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByTestId(T.input), 'delete');
    await fireEvent.press(screen.getByTestId(T.confirm));
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith('Your account was deleted.');
  });

  it('keeps the person signed in and says so when the deletion fails', async () => {
    const { DeleteAccountError } = require('../data/delete-account');
    mockDelete.mockRejectedValue(new DeleteAccountError('partial'));
    await render(<DeleteAccountScreen />);
    await screen.findByText('Diary');
    await fireEvent.press(screen.getByTestId(T.continue));
    await fireEvent.changeText(screen.getByTestId(T.input), 'DELETE');
    await fireEvent.press(screen.getByTestId(T.confirm));
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByTestId(T.error)).toHaveTextContent(
      "Some of your data couldn't be deleted yet. Try again.",
    );
  });

  it('offline: no check, Continue disabled, the offline note', async () => {
    mockOnline = false;
    await render(<DeleteAccountScreen />);
    expect(mockPreview).not.toHaveBeenCalled();
    expect(screen.getByTestId(T.offline)).toHaveTextContent(
      'Connect to the internet to delete your account.',
    );
    expect(screen.getByTestId(T.continue).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it('a failed check can be tried again', async () => {
    mockPreview.mockRejectedValueOnce(new Error('x'));
    await render(<DeleteAccountScreen />);
    await screen.findByTestId(T.checkFailed);
    await fireEvent.press(screen.getByTestId(T.retry));
    await waitFor(() => expect(screen.getByText('Diary')).toBeTruthy());
  });
});
