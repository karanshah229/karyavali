/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';
import { Keyboard } from 'react-native';
import { Share } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import type { PersonRow } from '@/features/contacts/domain/people';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { useAuthStore } from '@/stores/auth';

import { InviteBanner, useInviteBannerDismissals } from './invite-banner';
import { PeoplePicker, type PeoplePickerHandle } from './people-picker';

let mockKeyboardOpen = false;
jest.mock('@/components/ui/sheet-keyboard', () => ({
  ...jest.requireActual('@/components/ui/sheet-keyboard'),
  useSheetKeyboardOpen: () => mockKeyboardOpen,
}));
jest.mock('@/features/tasks/data/share', () => ({ useWhatsAppInstalled: () => false }));
jest.mock('@shopify/flash-list', () =>
  require('@/features/tasks/__fixtures__/stubs').flashListStub(),
);
jest.mock('@/lib/firebase/callables', () => ({ ensureDormantPerson: jest.fn() }));
// M3 groups (T10 "Groups" section): none here; the group logic is tested in picker-groups.test.ts.
jest.mock('@/data/groups', () => ({
  useGroups: () => ({ data: [], loading: false, error: null }),
}));
/** KD-103: in the project with own tasks only. */
let mockOwnTasks: string[] = [];
jest.mock('@/data/members', () => ({
  useProjectCard: (projectId: string | null) => ({
    data: projectId ? { taskPeopleIds: ['amit', 'me', ...mockOwnTasks] } : null,
  }),
  useMembers: (projectId: string | null) => ({
    data: !projectId
      ? []
      : [
          { personId: 'me', role: 'owner', state: 'active' },
          { personId: 'amit', role: 'viewer', state: 'active' },
        ],
    loading: false,
    error: null,
  }),
}));
jest.mock('@/data/people', () => ({
  usePublicPeople: () => ({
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
      displayName: null,
      avatarUrl: null,
      phoneMasked: 'r',
    },
    zed: {
      personId: 'zed',
      state: 'active',
      displayName: null,
      avatarUrl: null,
      phoneMasked: '+91 •••• 12',
    },
  }),
}));
jest.mock('@/features/contacts/data/contacts-service', () => ({
  addManualContact: jest.fn(),
  matchAll: jest.fn(() => Promise.resolve()),
  refreshContacts: jest.fn(() => Promise.resolve()),
  requestPermission: jest.fn(() => Promise.resolve()),
}));

const mockRows: PersonRow[] = [
  {
    phoneE164: '+919000000002',
    localName: 'Bela',
    numberLabel: null,
    source: 'device',
    sourceId: 'b',
    displayName: 'Bela',
    match: { personId: 'bela', state: 'active', displayName: 'Bela', avatarUrl: null },
    onKaryavali: true,
    avatarUrl: null,
  },
  {
    phoneE164: '+919000000003',
    localName: 'Plumber Rajesh',
    numberLabel: null,
    source: 'device',
    sourceId: 'r',
    displayName: 'Plumber Rajesh',
    match: { personId: 'raj', state: 'dormant', displayName: null, avatarUrl: null },
    onKaryavali: false,
    avatarUrl: null,
  },
];
jest.mock('@/features/contacts/hooks/use-people', () => ({ usePeopleRows: () => mockRows }));

beforeEach(() => {
  mockKeyboardOpen = false;
  useAuthStore.setState({ pid: 'me', profile: { displayName: 'Karan', avatarUrl: null } as never });
  useContactsStore.setState({
    permission: { status: 'granted', canAskAgain: true, limited: false },
    matchStatus: 'idle',
  });
});

const options = {
  projectId: 'p1',
  projectName: 'Home setup',
  personal: false,
  isOwner: true,
};

describe('PeoplePicker (T10)', () => {
  it('Assign: shows the sections and returns added and removed people', async () => {
    const onDone = jest.fn();
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={onDone} />);
    await act(async () =>
      ref.current?.present({ ...options, mode: 'assign', initialIds: ['amit'] }),
    );

    expect(screen.getByTestId(TestIds.peoplePicker.section('you'))).toBeTruthy();
    // The "You" row's avatar uses your real name's initials, not "Y".
    const youRow = within(screen.getByTestId(TestIds.peoplePicker.row('me')));
    expect(youRow.getByText('You')).toBeTruthy();
    expect(youRow.getByText('K', { includeHiddenElements: true })).toBeTruthy();
    expect(youRow.queryByText('Y', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId(TestIds.peoplePicker.section('project'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.peoplePicker.section('on-app'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.peoplePicker.section('not-on-app'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.peoplePicker.selected('amit'))).toBeTruthy();

    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.row('raj')));
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.row('amit')));
    // Rajesh is not a member and the viewer owns the project: "Add as a Member" shows.
    expect(screen.getByTestId(TestIds.peoplePicker.alsoAddToggle)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.done));

    const [result] = onDone.mock.calls[0];
    expect(result.mode).toBe('assign');
    expect(result.added.map((p: { key: string }) => p.key)).toEqual(['raj']);
    expect(result.removed.map((p: { key: string }) => p.key)).toEqual(['amit']);
    expect(result.alsoAddToProject).toBe(false);
  });

  it('KD-103: lists who is in with own tasks only, and says what each choice lets them see', async () => {
    mockOwnTasks = ['bela'];
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={jest.fn()} />);
    await act(async () =>
      ref.current?.present({ ...options, mode: 'assign', initialIds: ['raj'] }),
    );
    // Once, in the project, not among the contacts.
    const row = within(screen.getByTestId(TestIds.peoplePicker.row('bela')));
    expect(row.getByText('Own tasks only')).toBeTruthy();
    // raj is on the task already: nothing to choose.
    expect(screen.queryByTestId(TestIds.peoplePicker.alsoAddToggle)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.row('bela')));
    expect(screen.getByText('Add as a Member')).toBeTruthy();
    expect(screen.getByText(/will see only their own tasks in Home setup\.$/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.alsoAddToggle));
    expect(screen.getByText(/will see all tasks in Home setup\.$/)).toBeTruthy();
    mockOwnTasks = [];
  });

  it('KD-103: while typing, the explanation leaves the room to "Done"', async () => {
    mockKeyboardOpen = true;
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={jest.fn()} />);
    await act(async () => ref.current?.present({ ...options, mode: 'assign', initialIds: [] }));
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.row('raj')));
    expect(screen.getByText('Add as a Member')).toBeTruthy();
    expect(screen.queryByText(/will see only/)).toBeNull();
    // Choosing closes the keyboard, so that what they will see is there to read.
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.alsoAddToggle));
    expect(dismiss).toHaveBeenCalled();
  });

  it('KD-77: from outside the project, its people come from the card, by name only', async () => {
    const onDone = jest.fn();
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={onDone} />);
    await act(async () =>
      ref.current?.present({
        ...options,
        isOwner: false,
        mode: 'assign',
        initialIds: ['me'],
        // zed has no name yet: only part of a number is known, so they are not listed.
        cardMemberIds: ['amit', 'zed'],
      }),
    );
    expect(screen.getByTestId(TestIds.peoplePicker.section('project'))).toBeTruthy();
    const row = within(screen.getByTestId(TestIds.peoplePicker.row('amit')));
    expect(row.getByText('Amit')).toBeTruthy();
    // amit is a Viewer, which is not for people outside to know.
    expect(row.queryByText('Viewer')).toBeNull();
    expect(screen.queryByTestId(TestIds.peoplePicker.row('zed'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.row('amit')));
    expect(screen.queryByTestId(TestIds.peoplePicker.alsoAddToggle)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.done));
    expect(onDone.mock.calls[0][0].added.map((p: { key: string }) => p.key)).toEqual(['amit']);
  });

  it('Add to project: Add is disabled until someone is chosen, then returns the role', async () => {
    const onDone = jest.fn();
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={onDone} />);
    await act(async () => ref.current?.present({ ...options, mode: 'add' }));

    expect(screen.queryByTestId(TestIds.peoplePicker.section('you'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.done));
    expect(onDone).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Both see every task in Home setup. Members can add and change tasks. Viewers can only look.',
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.row('bela')));
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.role('viewer')));
    await fireEvent.press(screen.getByTestId(TestIds.peoplePicker.done));
    const [result] = onDone.mock.calls[0];
    expect(result).toMatchObject({ mode: 'add', role: 'viewer' });
    expect(result.selected[0]).toMatchObject({ personId: 'bela', state: 'active' });
  });

  it('offers "Add {number}" for an unknown number and shows no-results text', async () => {
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={jest.fn()} />);
    await act(async () => ref.current?.present({ ...options, mode: 'add' }));
    await fireEvent.changeText(screen.getByTestId(TestIds.peoplePicker.search), '98765 43210');
    expect(screen.getByTestId(TestIds.peoplePicker.noResults)).toBeTruthy();
    expect(screen.getByTestId(TestIds.peoplePicker.addNumberRow)).toBeTruthy();
  });
});

describe('InviteBanner (12.4.3)', () => {
  beforeEach(() => useInviteBannerDismissals.setState({ dismissed: {} }));

  it('shows for dormant assignees with a number and opens the share sheet', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await render(<InviteBanner taskId="t1" taskTitle="Fix tap" assigneeIds={['raj', 'amit']} />);
    expect(
      screen.getByText(
        "Plumber Rajesh isn't on Karyavali yet. Send them the task on WhatsApp so they know.",
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.inviteBanner.send));
    expect(share).toHaveBeenCalledWith({
      message: expect.stringContaining('I\'ve assigned you "Fix tap" on Karyavali.'),
    });
  });

  it('"Not now" hides it; nobody dormant = no banner', async () => {
    await render(<InviteBanner taskId="t1" taskTitle="Fix tap" assigneeIds={['raj']} />);
    await fireEvent.press(screen.getByTestId(TestIds.inviteBanner.notNow));
    expect(screen.queryByTestId(TestIds.inviteBanner.banner)).toBeNull();
    await render(<InviteBanner taskId="t2" taskTitle="x" assigneeIds={['amit']} />);
    expect(screen.queryByTestId(TestIds.inviteBanner.banner)).toBeNull();
  });
});
