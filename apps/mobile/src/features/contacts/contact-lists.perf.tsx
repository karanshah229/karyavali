/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
/**
 * KD-97: what the contact flows cost with 500, 1,000 and 2,000 contacts. Not part of `npm test`:
 *
 *   npm run perf:contacts
 *
 * Prints a table per flow: milliseconds on this computer (the middle of a few runs; a phone is
 * many times slower), and counts that are the same on every machine: numbers normalised, names
 * compared, names stripped of accents, person rows drawn, saves of the match cache.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import * as React from 'react';
import { View } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import { defaultPersonChoices } from '@/features/import-export/domain/import-wizard';
import { personCandidates } from '@/features/import-export/domain/person-candidates';
import { PeoplePicker, type PeoplePickerHandle } from '@/features/members/components/people-picker';
import { usePersonDirectory } from '@/features/members/hooks/use-person-directory';
import { mentionCandidates } from '@/features/tasks/domain/mention-people';
import { useAuthStore } from '@/stores/auth';
import { addressBook } from '@/test/address-book';
import { contactWork, countContactWork, resetContactWork } from '@/test/contact-work';
import { useListWindow } from '@/test/list-window';

import { refreshContacts } from './data/contacts-service';
import { usePeopleRows } from './hooks/use-people';
import { PeopleScreen } from './screens/people-screen';
import { useContactsStore } from './stores/contacts';

const mockCalls = { normalise: 0, rows: 0, saves: 0, server: 0 };
let mockBook: ReturnType<typeof addressBook> = [];

jest.mock('@karyavali/shared', () => {
  const real = jest.requireActual('@karyavali/shared');
  return {
    ...real,
    normalizePhone: (...args: unknown[]) => {
      mockCalls.normalise += 1;
      return real.normalizePhone(...args);
    },
  };
});
jest.mock('@/components/person-avatar', () => ({
  PersonAvatar: () => {
    mockCalls.rows += 1;
    return null;
  },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: () => Promise.resolve(null),
  setItem: (name: string) => {
    if (name === 'karyavali.contacts') mockCalls.saves += 1;
    return Promise.resolve();
  },
  removeItem: () => Promise.resolve(),
}));
jest.mock('@shopify/flash-list', () => require('@/test/list-window'));
jest.mock('expo-contacts/legacy', () => ({
  Fields: { Name: 'name', PhoneNumbers: 'phoneNumbers' },
  getPermissionsAsync: async () => ({ status: 'granted', canAskAgain: true }),
  // A fresh copy each time, as from the phone.
  getContactsAsync: async () => ({
    data: mockBook.map((c) => ({
      id: c.id,
      name: c.name,
      phoneNumbers: c.phones.map((p) => ({ ...p })),
    })),
  }),
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('@/lib/firebase/callables', () => ({
  MATCH_BATCH_MAX: 500,
  ensureDormantPerson: jest.fn(),
  matchContacts: async (phones: string[]) => {
    mockCalls.server += 1;
    return require('@/test/address-book').matchesFor(phones);
  },
}));
jest.mock('@react-native-firebase/firestore', () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  onSnapshot: () => () => undefined,
  serverTimestamp: () => 0,
  setDoc: () => Promise.resolve(),
  deleteDoc: () => Promise.resolve(),
  addDoc: () => Promise.resolve(),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => true }));
jest.mock('@/data/groups', () => {
  const none = { data: [], loading: false, error: null };
  return { useGroups: () => none };
});
jest.mock('@/data/members', () => {
  const members = {
    data: [{ personId: 'me', role: 'owner', state: 'active' }],
    loading: false,
    error: null,
  };
  return { useMembers: () => members };
});
jest.mock('@/data/mutations', () => ({ newId: () => 'phone' }));
jest.mock('@/features/tasks/data/share', () => ({ useWhatsAppInstalled: () => false }));

countContactWork();

const SIZES = [500, 1000, 2000];
type Line = Record<string, string | number>;
const table: Line[] = [];

async function settle() {
  await act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });
}

/** Runs a step a few times; keeps the middle time and the highest counts. */
async function measure(flow: string, contacts: number, runs: number, step: (i: number) => unknown) {
  const times: number[] = [];
  const line: Line = {};
  for (let i = 0; i < runs; i += 1) {
    resetContactWork();
    Object.assign(mockCalls, { normalise: 0, rows: 0, saves: 0, server: 0 });
    const from = performance.now();
    await step(i);
    times.push(performance.now() - from);
    const { compares, folds } = contactWork();
    for (const [k, count] of Object.entries({ ...mockCalls, compares, folds }))
      line[k] = Math.max(count, Number(line[k] ?? 0));
  }
  times.sort((a, b) => a - b);
  const ms = Number(times[Math.floor(times.length / 2)]?.toFixed(1));
  table.push({ flow, contacts, ms, ...line });
}

/** A task list: 20 rows that each show the people of a task. */
function TaskFaces() {
  const directory = usePersonDirectory(['p911000010008']);
  return <View accessibilityLabel={directory.nameOf('p911000010008')} />;
}

afterAll(() => {
  const cols = ['flow', 'contacts', 'ms', 'normalise', 'compares', 'folds', 'rows', 'saves', 'server']; // prettier-ignore
  const lines = [cols, cols.map(() => '---'), ...table.map((l) => cols.map((c) => l[c]))];
  process.stdout.write(`\n${lines.map((l) => `| ${l.join(' | ')} |`).join('\n')}\n`);
});

describe.each(SIZES)('%i contacts', (n) => {
  const letters = ['a', 'as', 'ash', 'asha', 'asha ', 'asha p', ''];

  beforeEach(async () => {
    mockBook = addressBook(n);
    useListWindow.setState({ start: 0 });
    useAuthStore.setState({ pid: 'me', profile: { displayName: 'Me', avatarUrl: null } as never });
    useContactsStore.getState().reset();
  });

  it('app start, with a list of 20 tasks on screen', async () => {
    await render(<>{Array.from({ length: 20 }, (_, i) => <TaskFaces key={i} />)}</>); // prettier-ignore
    await measure('App start, 20 task rows', n, 1, async () => {
      await act(async () => refreshContacts());
      await settle();
    });
    await measure('Contacts read again, unchanged', n, 3, async () => {
      await act(async () => refreshContacts());
      await settle();
    });
  });

  it('Settings > People', async () => {
    await refreshContacts();
    let view: Awaited<ReturnType<typeof render>> | null = null;
    await measure('People: open', n, 3, async () => {
      await view?.unmount();
      view = await render(<PeopleScreen />);
      await settle();
    });
    await measure('People: type or clear', n, letters.length, (i) =>
      fireEvent.changeText(screen.getByTestId(TestIds.people.searchInput), letters[i] ?? ''),
    );
    await fireEvent.changeText(screen.getByTestId(TestIds.people.searchInput), '');
    await measure('People: scroll by 8 rows', n, 5, (i) =>
      act(async () => useListWindow.setState({ start: 8 * (i + 1) })),
    );
  });

  it('people picker', async () => {
    await refreshContacts();
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={jest.fn()} />);
    const options = { mode: 'add', projectId: 'p', projectName: 'Shed', personal: false, isOwner: true } as const; // prettier-ignore
    await measure('Picker: open', n, 3, async () => {
      await act(async () => ref.current?.present(options));
      await settle();
    });
    const boxes = () => screen.getAllByRole('checkbox');
    await measure('Picker: tick a person', n, 5, (i) =>
      fireEvent.press(boxes()[i] as NonNullable<ReturnType<typeof boxes>[number]>),
    );
    await measure('Picker: type or clear', n, letters.length, (i) =>
      fireEvent.changeText(screen.getByTestId(TestIds.peoplePicker.search), letters[i] ?? ''),
    );
  });

  it('@ in a comment, and import', async () => {
    await refreshContacts();
    const rows = (await renderHook(() => usePeopleRows())).result.current;
    const contacts = rows.flatMap((r) =>
      r.match
        ? [{ personId: r.match.personId, name: r.displayName, avatarUrl: null, onApp: r.onKaryavali }] // prettier-ignore
        : [],
    );
    const names = Array.from({ length: 40 }, (_, i) => ({
      key: `n${i}`,
      name: contacts[i]?.name ?? '',
      count: 1,
    }));
    await measure('Import: match 40 names', n, 3, () => {
      const people = personCandidates(
        contacts.map((c) => c.personId),
        rows,
        (id) => [id],
      );
      defaultPersonChoices(names, people, false);
    });
    const input = {
      viewerId: 'me',
      taskOnly: false,
      assigneeIds: [],
      creatorId: 'me',
      commenterIds: [],
      memberIds: [],
      contacts,
      person: (id: string) => ({ name: id, avatarUrl: null, dormant: false }),
    };
    await measure('Mention: type or clear', n, letters.length, (i) =>
      mentionCandidates(input, letters[i] ?? ''),
    );
  });
});
