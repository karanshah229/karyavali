import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import * as inbox from '@/features/inbox/data/inbox';
import { useAuthStore } from '@/stores/auth';

import { NumberChangedHost } from './number-changed-sheet';
import * as data from '../data/number-change';
import { useNumberChange } from '../stores/number-change';

jest.mock('expo-router', () => ({ usePathname: () => '/' }));
jest.mock('@/data/collab', () => ({
  useVisibleCorpus: () => ({
    loading: false,
    projects: [],
    taskOnlyProjectIds: new Set(),
    tasks: [
      { creatorId: 'me', assigneeIds: ['pR'], statusCategory: 'open', deletedAt: null },
      { creatorId: 'me', assigneeIds: ['pR'], statusCategory: 'done', deletedAt: null },
      { creatorId: 'other', assigneeIds: ['pR'], statusCategory: 'open', deletedAt: null },
    ],
  }),
}));
jest.mock('@/hooks/use-network', () => ({ isOnlineNow: jest.fn(async () => true) }));
jest.mock('@/features/inbox/data/inbox', () => ({
  fileNumberChanged: jest.fn(),
  resolveNumberChanged: jest.fn(),
}));
jest.mock('../data/number-change', () => ({ reassignPerson: jest.fn() }));

const change = {
  personId: 'pR',
  contactName: 'Rajesh',
  oldPhoneE164: '+919876543210',
  newPhoneE164: '+919123456789',
};
const m = data as jest.Mocked<typeof data>;
const mi = inbox as jest.Mocked<typeof inbox>;

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  useNumberChange.setState({ queue: [change], handled: {}, pendingMoves: [], snapshot: {} });
});

describe('P8 Number changed', () => {
  it('shows the counts of my tasks and files an Inbox row on "Decide later"', async () => {
    await render(<NumberChangedHost />);
    expect(screen.getByText('Rajesh has a new number')).toBeTruthy();
    expect(screen.getByText('1 open and 1 done tasks will move to the new number.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.numberChanged.later));
    expect(mi.fileNumberChanged).toHaveBeenCalledWith(
      expect.objectContaining({ personId: 'pR', newPhoneE164: '+919123456789' }),
    );
    expect(useNumberChange.getState().queue).toEqual([]);
  });

  it('moves the tasks with reassignPerson', async () => {
    m.reassignPerson.mockResolvedValue({
      mode: 'moved',
      toPersonId: 'pN',
      toActive: false,
      movedOpen: 1,
      movedDone: 1,
      movedMemberships: 0,
    });
    await render(<NumberChangedHost />);
    await fireEvent.press(screen.getByTestId(TestIds.numberChanged.optionMove));
    await fireEvent.press(screen.getByTestId(TestIds.numberChanged.confirm));
    await act(async () => undefined);
    expect(m.reassignPerson).toHaveBeenCalledWith({
      fromPersonId: 'pR',
      toPhoneE164: '+919123456789',
      scope: 'all_mine',
    });
    expect(screen.getByTestId(TestIds.numberChanged.result)).toHaveTextContent(
      "Moved 2 tasks to Rajesh's new number.",
    );
  });

  it('keeps tasks as they are by default', async () => {
    m.reassignPerson.mockResolvedValue({} as never);
    await render(<NumberChangedHost />);
    await fireEvent.press(screen.getByTestId(TestIds.numberChanged.confirm));
    expect(m.reassignPerson).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'keep_history' }),
    );
    expect(useNumberChange.getState().handled).toEqual({ 'pR:+919123456789': true });
  });
});
