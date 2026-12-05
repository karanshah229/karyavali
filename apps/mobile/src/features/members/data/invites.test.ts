import { buildEntries, toRows, withResolvedMatch } from '@/features/contacts/domain/people';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { ensureDormantPerson } from '@/lib/firebase/callables';

import { resolvePeople } from './invites';
import { buildDirectory, type ContactHit } from '../domain/directory';

jest.mock('@/lib/firebase/callables', () => ({
  ensureDormantPerson: jest.fn(async () => ({ personId: 'dorm1', state: 'dormant' })),
}));

const PHONE = '+919000012345';

beforeEach(() => {
  jest.clearAllMocks();
  useContactsStore.getState().reset();
});

/** usePersonDirectory's contact map, from the store as it is now. */
function directoryNow() {
  const { device, manual, matches } = useContactsStore.getState();
  const rows = toRows(buildEntries(device, manual, '91', null), matches);
  const contactsByPerson = new Map<string, ContactHit>();
  for (const r of rows) {
    const id = r.match?.personId;
    if (id) contactsByPerson.set(id, { localName: r.localName, phoneE164: r.phoneE164 });
  }
  return buildDirectory({
    contactsByPerson,
    publicPeople: {
      dorm1: {
        personId: 'dorm1',
        state: 'dormant',
        displayName: null,
        avatarUrl: null,
        phoneMasked: '+91 90000-XXXXX',
      },
    } as never,
    viewer: { personId: 'me', name: 'Karan', avatarUrl: null },
    fallbackName: 'Someone',
  });
}

describe('dormant contact assigned task-only (M2a device bug)', () => {
  it('resolvePeople remembers the new personId, so the contact name and number show', async () => {
    useContactsStore.getState().set({
      device: [
        { id: 'c1', name: 'Not Joined Contact', phones: [{ number: PHONE, label: 'mobile' }] },
      ],
    });
    // Before: the contact is "Not on Karyavali yet" with no match, so the person is masked.
    expect(directoryNow().get('dorm1').name).toBe('+91 90000-XXXXX');

    const [resolved] = await resolvePeople([
      {
        key: PHONE,
        personId: null,
        phoneE164: PHONE,
        name: 'Not Joined Contact',
        avatarUrl: null,
        dormant: true,
        state: null,
      },
    ]);
    expect(ensureDormantPerson).toHaveBeenCalledWith(PHONE);
    expect(resolved?.personId).toBe('dorm1');

    const info = directoryNow().get('dorm1');
    expect(info.name).toBe('Not Joined Contact');
    expect(info.phoneE164).toBe(PHONE); // InviteBanner needs the number
    expect(info.dormant).toBe(true);
  });
});

describe('withResolvedMatch', () => {
  it('adds a match without touching others', () => {
    const other = { personId: 'a', state: 'active' as const, displayName: 'A', avatarUrl: null };
    expect(withResolvedMatch({ '+1': other }, PHONE, 'd', 'dormant')).toEqual({
      '+1': other,
      [PHONE]: { personId: 'd', state: 'dormant', displayName: null, avatarUrl: null },
    });
  });

  it('keeps the profile name and avatar of the same person', () => {
    const m = { personId: 'd', state: 'dormant' as const, displayName: 'D', avatarUrl: 'u' };
    expect(withResolvedMatch({ [PHONE]: m }, PHONE, 'd', 'active')[PHONE]).toEqual({
      ...m,
      state: 'active',
    });
  });
});
