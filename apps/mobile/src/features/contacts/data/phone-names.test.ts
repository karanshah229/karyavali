import { deleteDoc, setDoc } from '@react-native-firebase/firestore';

import { useAuthStore } from '@/stores/auth';

import { syncPhoneNames } from './phone-names';
import { useContactsStore } from '../stores/contacts';

import type { PersonEntry } from '../domain/people';

jest.mock('@react-native-firebase/firestore', () => ({
  deleteDoc: jest.fn(() => Promise.resolve()),
  doc: jest.fn((_db: unknown, path: string) => path),
  serverTimestamp: jest.fn(() => 'NOW'),
  setDoc: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/lib/firebase', () => ({ db: () => ({}) }));
jest.mock('@/data/mutations', () => ({ newId: () => 'phone1' }));

const entry = (over: Partial<PersonEntry>): PersonEntry => ({
  phoneE164: '+919000000002',
  localName: 'Ravi',
  numberLabel: null,
  source: 'device',
  sourceId: 'c1',
  ...over,
});
const match = { personId: 'p2', state: 'active' as const, displayName: null, avatarUrl: null };
const granted = { status: 'granted' as const, canAskAgain: true, limited: false };

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' });
  useContactsStore.setState({
    webNames: true,
    sentNames: null,
    permission: granted,
    matches: { '+919000000002': match },
  });
});

describe('names for the web app', () => {
  it('saves only address-book contacts who are on Karyavali, once', () => {
    const entries = [
      entry({}),
      entry({ phoneE164: '+919000000009', localName: 'Not here' }),
      entry({ phoneE164: '+919000000002', localName: 'Manual', source: 'manual' }),
    ];
    syncPhoneNames(entries);
    syncPhoneNames(entries);
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(setDoc).toHaveBeenCalledWith('people/me/phoneContacts/phone1', {
      people: [{ name: 'Ravi', phoneE164: '+919000000002' }],
      updatedAt: 'NOW',
    });
  });

  it('saves nothing until the person allows it', () => {
    useContactsStore.setState({ webNames: null });
    syncPhoneNames([entry({})]);
    expect(setDoc).not.toHaveBeenCalled();
    expect(deleteDoc).not.toHaveBeenCalled();
  });

  it('removes the saved names when it or contacts are turned off', () => {
    syncPhoneNames([entry({})]);
    useContactsStore.setState({ permission: { ...granted, status: 'denied' } });
    syncPhoneNames([]);
    expect(deleteDoc).toHaveBeenCalledWith('people/me/phoneContacts/phone1');
    expect(useContactsStore.getState().sentNames).toBeNull();
  });
});
