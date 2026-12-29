/**
 * Generated address books for tests of large contact lists (KD-97). Nobody real: names are put
 * together from short lists and numbers count up. The same size always gives the same people.
 */
import type { DeviceContact, MatchInfo } from '@/features/contacts/domain/people';

const FIRST = [
  'Asha', 'Bela', 'Chirag', 'Deepa', 'Élodie', 'Farhan', 'Gita', 'Hugo', 'Ishaan', 'Zoë',
  'आशा', 'दीपक', 'किरण', 'मीरा', 'सुनील', 'ज्योति',
]; // prettier-ignore
const LAST = [
  'Patil', 'Verma', 'Nair', 'Muñoz', 'Smith', 'Khan', 'Rao', 'Okafor', 'Müller', 'Plumber',
  'शर्मा', 'वर्मा', 'पटेल', 'जोशी',
]; // prettier-ignore

/**
 * `n` contacts in a mixed order: one to three numbers each, written the way people write them. The
 * numbers are nobody's: no Indian number starts with 10, and the UK ones are kept for films.
 */
export function addressBook(n: number): DeviceContact[] {
  return Array.from({ length: n }, (_, at) => {
    const i = (at * 7919) % n; // not already sorted
    const d = String(10000 + i).slice(-5);
    const work = String(20000 + i).slice(-5);
    const phones: DeviceContact['phones'] = [
      { number: `+91 10000 ${d}`, digits: null, label: 'mobile' },
    ];
    // The same number again, written differently, as address books often have it.
    if (i % 4 === 0) phones.push({ number: `010000-${d}`, digits: null, label: 'mobile' });
    if (i % 3 === 0) phones.push({ number: `10001${work}`, digits: null, label: 'work' });
    if (i % 5 === 0) {
      const uk = String(900000 + ((i / 5) % 1000));
      phones.push({ number: `+44 7700 ${uk}`, digits: null, label: 'home' });
    }
    if (i % 50 === 0) phones.push({ number: '*121#', digits: null, label: 'other' });
    return {
      id: `c${i}`,
      name: `${FIRST[i % FIRST.length]} ${LAST[(i * 5) % LAST.length]} ${i}`,
      phones,
    };
  });
}

/** What the server says about these numbers: every 8th is on Karyavali, every 8th was invited. */
export function matchesFor(phones: readonly string[]): (MatchInfo & { phoneE164: string })[] {
  return phones.flatMap((phoneE164) => {
    const n = Number(phoneE164.slice(-5)) % 8;
    if (n > 1) return [];
    return [
      {
        phoneE164,
        personId: `p${phoneE164.slice(1)}`,
        state: n === 0 ? ('active' as const) : ('dormant' as const),
        displayName: n === 0 ? `Profile ${phoneE164.slice(-4)}` : null,
        avatarUrl: null,
      },
    ];
  });
}
