import { describe, expect, it } from 'vitest';

import { buildPhoneContacts, mergePhoneContacts } from '../src/phoneContacts';

describe('phone contacts for the web app', () => {
  it('keeps one trimmed name per number, in a stable order', () => {
    const doc = buildPhoneContacts(
      [
        { name: ' Ravi ', phoneE164: '+919000000002' },
        { name: 'Asha', phoneE164: '+919000000001' },
        { name: 'Ravi work', phoneE164: '+919000000002' },
        { name: '  ', phoneE164: '+919000000003' },
      ],
      'now',
    );
    expect(doc).toEqual({
      people: [
        { name: 'Asha', phoneE164: '+919000000001' },
        { name: 'Ravi', phoneE164: '+919000000002' },
      ],
      updatedAt: 'now',
    });
  });

  it('refuses numbers that are not E.164', () => {
    expect(() => buildPhoneContacts([{ name: 'A', phoneE164: '90000' }], 0)).toThrow();
  });

  it('merges phones, the newest one winning', () => {
    expect(
      mergePhoneContacts([
        { people: [{ name: 'Old', phoneE164: '+911' }], updatedAtMs: 1 },
        { people: [{ name: 'New', phoneE164: '+911' }, { name: 5 }], updatedAtMs: 2 },
        { people: 'broken', updatedAtMs: 3 },
      ]),
    ).toEqual([{ name: 'New', phoneE164: '+911' }]);
  });
});
