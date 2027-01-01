/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
/**
 * KD-97: the contact flows stay quick with a large address book. The tests count the work (numbers
 * normalised, names compared, names stripped of accents, person rows drawn, saves of the match
 * cache) and fail when a letter, a tick or a refresh goes through the whole address book again.
 *
 *   npm run perf:contacts
 *
 * runs the same with 500, 1,000 and 2,000 contacts and prints a table, with milliseconds on this
 * computer (the middle of a few runs; a phone is many times slower).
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
import { useListWindow, WINDOW } from '@/test/list-window';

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
  const card = { data: { taskPeopleIds: [] }, loading: false };
  return { useMembers: () => members, useProjectCard: () => card };
});
jest.mock('@/data/mutations', () => ({ newId: () => 'phone' }));
jest.mock('@/features/tasks/data/share', () => ({ useWhatsAppInstalled: () => false }));

countContactWork();

const PERF = process.env.npm_lifecycle_event === 'perf:contacts';
const SIZES = PERF ? [500, 1000, 2000] : [100, 400];
type Counts = Record<'normalise' | 'compares' | 'folds' | 'rows' | 'saves' | 'server', number>;
const table: (Counts & { flow: string; contacts: number; ms: number })[] = [];

async function settle() {
  await act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });
}

/** Runs a step a few times; returns the highest counts and notes the middle time. */
async function measure(
  flow: string,
  contacts: number,
  runs: number,
  step: (i: number) => unknown,
): Promise<Counts> {
  const times: number[] = [];
  const most: Counts = { normalise: 0, compares: 0, folds: 0, rows: 0, saves: 0, server: 0 };
  for (let i = 0; i < runs; i += 1) {
    resetContactWork();
    Object.assign(mockCalls, { normalise: 0, rows: 0, saves: 0, server: 0 });
    const from = performance.now();
    await step(i);
    times.push(performance.now() - from);
    const now: Counts = { ...mockCalls, ...contactWork() };
    for (const key of Object.keys(most) as (keyof Counts)[])
      most[key] = Math.max(most[key], now[key]);
  }
  times.sort((a, b) => a - b);
  const ms = Number(times[Math.floor(times.length / 2)]?.toFixed(1));
  table.push({ flow, contacts, ms, ...most });
  // `perf:contacts` only measures, also on code that would fail, so that a table is complete.
  return PERF ? { normalise: 0, compares: 0, folds: 0, rows: 0, saves: 0, server: 0 } : most;
}

/** A task list: 20 rows that each show the people of a task. */
function TaskFaces() {
  const directory = usePersonDirectory(['p911000010008']);
  return <View accessibilityLabel={directory.nameOf('p911000010008')} />;
}

afterAll(() => {
  if (!PERF) return;
  const cols = ['flow', 'contacts', 'ms', 'normalise', 'compares', 'folds', 'rows', 'saves', 'server'] as const; // prettier-ignore
  const lines = [cols, cols.map(() => '---'), ...table.map((l) => cols.map((c) => l[c]))];
  process.stdout.write(`\n${lines.map((l) => `| ${l.join(' | ')} |`).join('\n')}\n`);
});

describe.each(SIZES)('%i contacts', (n) => {
  const letters = ['as', 'ash', 'asha', 'asha ', 'asha p', ''];
  const type = (testID: string, text = '') =>
    fireEvent.changeText(screen.getByTestId(testID), text);

  beforeEach(() => {
    mockBook = addressBook(n);
    useListWindow.setState({ start: 0 });
    useAuthStore.setState({ pid: 'me', profile: { displayName: 'Me', avatarUrl: null } as never });
    useContactsStore.getState().reset();
  });

  it('app start reads each number once, whatever is on screen; a refresh reads none again', async () => {
    const tasks = Array.from({ length: 20 }, (_, i) => <TaskFaces key={i} />);
    await render(<>{tasks}</>);
    const refresh = async () => {
      await act(async () => refreshContacts());
      await settle();
    };
    const start = await measure('App start, 20 task rows', n, 1, refresh);
    expect(start.normalise).toBeLessThanOrEqual(mockBook.flatMap((c) => c.phones).length);
    expect(start.saves).toBeLessThanOrEqual(2);

    const again = await measure('Contacts read again, unchanged', n, 3, refresh);
    expect(again).toMatchObject({ normalise: 0, compares: 0, folds: 0 });
    expect(again.saves).toBeLessThanOrEqual(1);
  });

  it('Settings > People: a letter compares no names and draws only new rows', async () => {
    await refreshContacts();
    let view: Awaited<ReturnType<typeof render>> | null = null;
    const open = async () => {
      await view?.unmount();
      view = await render(<PeopleScreen />);
      await settle();
    };
    await measure('People: open, first time', n, 1, open);
    const opened = await measure('People: open again', n, 3, open);
    expect(opened).toMatchObject({ normalise: 0, compares: 0 });
    expect(opened.rows).toBeLessThanOrEqual(WINDOW);

    const search = TestIds.people.searchInput;
    await measure('People: first letter', n, 1, () => type(search, 'a'));
    const letter = await measure('People: next letters', n, letters.length, (i) =>
      type(search, letters[i]),
    );
    expect(letter).toMatchObject({ normalise: 0, compares: 0 });
    // The typed text itself.
    expect(letter.folds).toBeLessThanOrEqual(1);
    expect(letter.rows).toBeLessThanOrEqual(WINDOW);

    const scroll = await measure('People: scroll by 8 rows', n, 5, (i) =>
      act(async () => useListWindow.setState({ start: 8 * (i + 1) })),
    );
    expect(scroll).toMatchObject({ compares: 0, folds: 0 });
    expect(scroll.rows).toBeLessThanOrEqual(8);
  });

  it('people picker: a tick draws one row, a letter compares no names', async () => {
    await refreshContacts();
    const ref = React.createRef<PeoplePickerHandle>();
    await render(<PeoplePicker ref={ref} onDone={jest.fn()} />);
    const options = {
      mode: 'add',
      projectId: 'p',
      projectName: 'Shed',
      personal: false,
      isOwner: true,
    } as const;
    const open = async () => {
      await act(async () => ref.current?.present(options));
      await settle();
    };
    await measure('Picker: open, first time', n, 1, open);
    const opened = await measure('Picker: open again', n, 3, open);
    expect(opened).toMatchObject({ normalise: 0, compares: 0 });
    expect(opened.rows).toBeLessThanOrEqual(WINDOW);

    const ticks = 5;
    const tick = await measure('Picker: tick a person', n, ticks, (i) => {
      const box = screen.getAllByRole('checkbox')[i];
      return box && fireEvent.press(box);
    });
    expect(tick).toMatchObject({ normalise: 0, compares: 0, folds: 0 });
    // The ticked row, and the faces of those ticked so far above the list.
    expect(tick.rows).toBeLessThanOrEqual(1 + ticks);

    const search = TestIds.peoplePicker.search;
    await measure('Picker: first letter', n, 1, () => type(search, 'a'));
    const letter = await measure('Picker: next letters', n, letters.length, (i) =>
      type(search, letters[i]),
    );
    expect(letter).toMatchObject({ normalise: 0, compares: 0 });
    // The typed text (people and groups search on their own) and "You".
    expect(letter.folds).toBeLessThanOrEqual(4);
    expect(letter.rows).toBeLessThanOrEqual(WINDOW + ticks);
  });

  it('@ in a comment and the names of an import read each contact once', async () => {
    await refreshContacts();
    const rows = (await renderHook(() => usePeopleRows())).result.current;
    const contacts = rows.flatMap((r) =>
      r.match
        ? [
            {
              personId: r.match.personId,
              name: r.displayName,
              avatarUrl: null,
              onApp: r.onKaryavali,
            },
          ]
        : [],
    );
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
    await measure('Mention: first letter', n, 1, () => mentionCandidates(input, 'a'));
    const letter = await measure('Mention: next letters', n, letters.length, (i) =>
      mentionCandidates(input, letters[i] ?? ''),
    );
    expect(letter.folds).toBeLessThanOrEqual(1);

    const names = Array.from({ length: 40 }, (_, i) => ({
      key: `n${i}`,
      name: contacts[i]?.name ?? '',
      count: 1,
    }));
    const matched = await measure('Import: match 40 names', n, 3, () => {
      const ids = contacts.map((c) => c.personId);
      defaultPersonChoices(
        names,
        personCandidates(ids, rows, (id) => [id]),
        false,
      );
    });
    expect(matched.folds).toBeLessThanOrEqual(names.length + 2 * contacts.length);
  });
});
