import type { DeviceContact, MatchInfo } from '@/features/contacts/domain/people';

import {
  changeKey,
  contactSlots,
  detectNumberChanges,
  enqueueChanges,
  numbersLabel,
  type SlotSnapshot,
} from './detect';

const normalise = (p: DeviceContact['phones'][number]) =>
  p.number ? `+91${p.number.replace(/\D/g, '')}` : null;
const match = (personId: string, state: MatchInfo['state'] = 'active'): MatchInfo => ({
  personId,
  state,
  displayName: null,
  avatarUrl: null,
});
const rajesh = (number: string): DeviceContact => ({
  id: 'c1',
  name: 'Rajesh',
  phones: [{ number, label: 'mobile' }],
});

describe('contact slots', () => {
  it('keys numbers by contact and label, skipping labels used twice', () => {
    expect(
      contactSlots(
        {
          id: 'c1',
          name: 'R',
          phones: [
            { number: '1', label: 'Mobile' },
            { number: '2', label: 'work' },
            { number: '3', label: 'work' },
          ],
        },
        normalise,
      ),
    ).toEqual([{ slot: 'c1|mobile', phoneE164: '+911' }]);
  });
});

describe('detectNumberChanges (F9)', () => {
  it('only builds the snapshot the first time, for people on record', () => {
    const { changes, next } = detectNumberChanges({
      snapshot: {},
      contacts: [
        rajesh('9876543210'),
        { id: 'c2', name: 'X', phones: [{ number: '1', label: '' }] },
      ],
      matches: { '+919876543210': match('pR') },
      normalise,
    });
    expect(changes).toEqual([]);
    expect(next).toEqual({ 'c1|mobile': { phoneE164: '+919876543210', personId: 'pR' } });
  });

  it('finds a new number in the same slot', () => {
    const snapshot: SlotSnapshot = { 'c1|mobile': { phoneE164: '+919876543210', personId: 'pR' } };
    const { changes, next } = detectNumberChanges({
      snapshot,
      contacts: [rajesh('9123456789')],
      matches: {},
      normalise,
    });
    expect(changes).toEqual([
      {
        personId: 'pR',
        contactName: 'Rajesh',
        oldPhoneE164: '+919876543210',
        newPhoneE164: '+919123456789',
      },
    ]);
    // Remembered with the new number, so it is reported once.
    expect(next['c1|mobile']).toEqual({ phoneE164: '+919123456789', personId: 'pR' });
    expect(
      detectNumberChanges({
        snapshot: next,
        contacts: [rajesh('9123456789')],
        matches: {},
        normalise,
      }).changes,
    ).toEqual([]);
  });

  it('ignores a slot whose new number is the same person, and keeps missing contacts out', () => {
    const snapshot: SlotSnapshot = { 'c1|mobile': { phoneE164: '+911', personId: 'pR' } };
    expect(
      detectNumberChanges({
        snapshot,
        contacts: [rajesh('2')],
        matches: { '+912': match('pR') },
        normalise,
      }).changes,
    ).toEqual([]);
    expect(detectNumberChanges({ snapshot, contacts: [], matches: {}, normalise }).next).toEqual(
      {},
    );
  });
});

describe('queue', () => {
  const c = { personId: 'p', contactName: 'R', oldPhoneE164: '+1', newPhoneE164: '+2' };
  it('skips queued and handled changes', () => {
    expect(enqueueChanges([], [c, c], {})).toHaveLength(1);
    expect(enqueueChanges([], [c], { [changeKey(c)]: true })).toHaveLength(0);
  });
  it('spells the numbers for screen readers', () => {
    expect(numbersLabel('+91 98765 43210', '+91 91234 56789')).toBe(
      'Old number plus 91 98765 43210. New number plus 91 91234 56789.',
    );
  });
});
