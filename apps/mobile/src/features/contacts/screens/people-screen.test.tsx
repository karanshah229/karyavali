/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { PeopleScreen } from './people-screen';
import { useContactsStore } from '../stores/contacts';

const mockPush = jest.fn();
const mockHeaderRight = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useFocusEffect: () => undefined,
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: unknown } }) => {
      mockHeaderRight(options?.headerRight);
      return null;
    },
  },
}));
jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => true }));
jest.mock('@/data/groups', () => ({ useGroups: () => ({ data: [], loading: false }) }));
jest.mock('@/features/members/data/invites', () => ({ shareInvite: jest.fn() }));
jest.mock('@/lib/system-settings', () => ({ openSystemSettings: jest.fn() }));
jest.mock('../data/contacts-service', () => ({
  addFromContactPicker: jest.fn(),
  chooseMoreContacts: jest.fn(),
  matchAll: jest.fn(),
  refreshContacts: jest.fn(() => Promise.resolve()),
  requestPermission: jest.fn(),
  setWebNames: jest.fn(),
}));
let mockRows: unknown[] = [];
jest.mock('../hooks/use-people', () => ({ usePeopleRows: () => mockRows }));
// The FlashList is not under test: render its header, footer and empty slot.
jest.mock('../components/people-list', () => {
  const { View } = require('react-native');
  return {
    PeopleList: ({
      header,
      footer,
      empty,
      rows,
    }: {
      header: React.ReactNode;
      footer: React.ReactNode;
      empty: React.ReactNode;
      rows: unknown[];
    }) => (
      <View>
        {header}
        {rows.length === 0 ? empty : null}
        {footer}
      </View>
    ),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockRows = [];
  useContactsStore.getState().reset();
});

describe('P3 People: "Add by phone number" is the floating "+" (KD-30)', () => {
  it('opens P4 from the floating "+"; the header has no button', async () => {
    useContactsStore.getState().set({
      permission: { status: 'granted', canAskAgain: true, limited: false },
      deviceLoaded: true,
    });
    mockRows = [{ phoneE164: '+911', displayName: 'Asha', onKaryavali: true }];
    await render(<PeopleScreen />);
    expect(mockHeaderRight).toHaveBeenLastCalledWith(undefined);
    const fab = screen.getByTestId(TestIds.people.addButton);
    expect(fab.props.accessibilityLabel).toBe('Add by phone number');
    expect(fab.props.className).toContain('absolute');
    await fireEvent.press(fab);
    expect(mockPush).toHaveBeenCalledWith('/profile/add-person');
  });

  const queryFab = () =>
    screen.queryByTestId(TestIds.people.addButton, { includeHiddenElements: true });
  const granted = {
    permission: { status: 'granted', canAskAgain: true, limited: false },
    deviceLoaded: true,
  } as const;

  it('while empty, the empty-state button is the only one', async () => {
    useContactsStore.getState().set(granted);
    await render(<PeopleScreen />);
    expect(queryFab()).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.people.emptyAdd));
    expect(mockPush).toHaveBeenCalledWith('/profile/add-person');
  });

  it('keeps the floating "+" while contacts load or are checked', async () => {
    useContactsStore.getState().set({ ...granted, deviceLoaded: false });
    const { unmount } = await render(<PeopleScreen />);
    expect(queryFab()).toBeTruthy();
    await unmount();

    // Skeleton rows show in place of the empty state.
    useContactsStore.getState().set({ ...granted, matchStatus: 'checking' });
    await render(<PeopleScreen />);
    expect(queryFab()).toBeTruthy();
  });

  it.each(['undetermined', 'denied'] as const)(
    'contacts %s: with no one listed, the card has the button; with people, both',
    async (status) => {
      useContactsStore
        .getState()
        .set({ ...granted, permission: { status, canAskAgain: true, limited: false } });
      const { unmount } = await render(<PeopleScreen />);
      expect(screen.getByTestId(TestIds.people.addByPhone)).toBeOnTheScreen();
      expect(queryFab()).toBeNull();
      await unmount();

      mockRows = [{ phoneE164: '+911', displayName: 'Asha', onKaryavali: true }];
      await render(<PeopleScreen />);
      expect(queryFab()).toBeTruthy();
    },
  );

  it('keeps the floating "+" when a search finds no one', async () => {
    useContactsStore.getState().set(granted);
    mockRows = [{ phoneE164: '+911', displayName: 'Asha', onKaryavali: true }];
    await render(<PeopleScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.people.searchInput), 'zzz');
    expect(screen.queryByTestId(TestIds.people.emptyAdd)).toBeNull();
    expect(queryFab()).toBeTruthy();
  });
});
