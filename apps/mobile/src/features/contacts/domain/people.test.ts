import {
  buildEntries,
  chunk,
  filterRows,
  groupRows,
  matchInBatches,
  prettyLabel,
  resolveDisplayName,
  sortByName,
  toRows,
  type DeviceContact,
  type MatchInfo,
} from './people';

const device: DeviceContact[] = [
  {
    id: 'c1',
    name: 'Plumber Rajesh',
    phones: [
      { number: '+91 98765 43210', label: 'mobile' },
      { number: '098765 43210', label: 'home' }, // same number, other format
      { number: '022 1234 5678', label: '_$!<Work>!$_' },
    ],
  },
  { id: 'c2', name: 'Amit', phones: [{ digits: '9000000002', label: 'mobile' }] },
  { id: 'c3', name: 'Broken', phones: [{ number: '12' }] },
  { id: 'c4', name: 'Me', phones: [{ number: '9000000001' }] },
  { id: 'c5', name: 'Amit again', phones: [{ number: '+919000000002' }] },
];

describe('buildEntries', () => {
  const entries = buildEntries(
    device,
    [
      { id: 'm1', name: 'Dad', phoneE164: '+919000000003' },
      { id: 'm2', name: 'Dup', phoneE164: '+919000000002' },
    ],
    '91',
    '+919000000001',
  );

  it('makes one row per distinct normalised number, labelled when a contact has several', () => {
    const rajesh = entries.filter((e) => e.sourceId === 'c1');
    expect(rajesh.map((e) => [e.phoneE164, e.numberLabel])).toEqual([
      ['+919876543210', 'Mobile'],
      ['+912212345678', 'Work'],
    ]);
  });

  it('leaves single-number contacts unlabelled', () => {
    expect(entries.find((e) => e.sourceId === 'c2')?.numberLabel).toBeNull();
  });

  it('drops invalid numbers, my own number and duplicates across contacts', () => {
    expect(entries.some((e) => e.sourceId === 'c3')).toBe(false);
    expect(entries.some((e) => e.phoneE164 === '+919000000001')).toBe(false);
    expect(entries.filter((e) => e.phoneE164 === '+919000000002')).toHaveLength(1);
  });

  it('adds manual contacts not already in the address book', () => {
    expect(entries.find((e) => e.sourceId === 'm1')).toMatchObject({
      source: 'manual',
      localName: 'Dad',
    });
    expect(entries.some((e) => e.sourceId === 'm2')).toBe(false);
  });
});

describe('display names (L2)', () => {
  it('prefers local contact name, then profile name, then masked number', () => {
    expect(resolveDisplayName('Mom', 'Sunita', '+919876543210')).toBe('Mom');
    expect(resolveDisplayName(null, 'Sunita', '+919876543210')).toBe('Sunita');
    expect(resolveDisplayName('  ', ' ', '+919876543210')).toBe('+91 98765-XXXXX');
  });

  it('pretty-prints labels', () => {
    expect(prettyLabel('_$!<Mobile>!$_')).toBe('Mobile');
    expect(prettyLabel('cell')).toBe('Mobile');
    expect(prettyLabel('work mobile')).toBe('Work mobile');
    expect(prettyLabel('gym')).toBe('Gym');
    expect(prettyLabel('')).toBeNull();
    expect(prettyLabel(null)).toBeNull();
  });
});

describe('rows and sections', () => {
  const matches: Record<string, MatchInfo> = {
    '+919000000002': {
      personId: 'p2',
      state: 'active',
      displayName: 'Amit K',
      avatarUrl: 'https://x/a.jpg',
    },
    '+919000000003': { personId: 'p3', state: 'dormant', displayName: null, avatarUrl: null },
  };
  const rows = toRows(
    [
      {
        phoneE164: '+919000000002',
        localName: 'Amit',
        numberLabel: null,
        source: 'device',
        sourceId: 'c2',
      },
      {
        phoneE164: '+919000000003',
        localName: 'Dad',
        numberLabel: null,
        source: 'manual',
        sourceId: 'm1',
      },
      {
        phoneE164: '+919000000004',
        localName: null,
        numberLabel: null,
        source: 'device',
        sourceId: 'c9',
      },
    ],
    matches,
  );

  it('marks active matches as on Karyavali; dormant and unmatched are not', () => {
    expect(rows.map((r) => [r.displayName, r.onKaryavali])).toEqual([
      ['Amit', true],
      ['Dad', false],
      ['+91 90000-XXXXX', false],
    ]);
    expect(rows[0]?.avatarUrl).toBe('https://x/a.jpg');
  });

  it('groups and sorts', () => {
    const { on, notOn } = groupRows(sortByName(rows));
    expect(on.map((r) => r.displayName)).toEqual(['Amit']);
    expect(notOn.map((r) => r.displayName)).toEqual(['+91 90000-XXXXX', 'Dad']);
  });

  it('filters by name (accent-insensitive) or digits', () => {
    expect(filterRows(rows, 'dád').map((r) => r.sourceId)).toEqual(['m1']);
    expect(filterRows(rows, '00004').map((r) => r.sourceId)).toEqual(['c9']);
    expect(filterRows(rows, '')).toHaveLength(3);
  });
});

describe('matchInBatches', () => {
  it('splits into server-sized batches and merges matches', async () => {
    const phones = Array.from({ length: 1201 }, (_, i) => `+9190000${String(i).padStart(5, '0')}`);
    const call = jest.fn(async (batch: string[]) =>
      batch
        .filter((p) => p.endsWith('7'))
        .map((p) => ({
          phoneE164: p,
          personId: `id${p}`,
          state: 'active' as const,
          displayName: null,
          avatarUrl: null,
        })),
    );
    const result = await matchInBatches([...phones, phones[0] ?? ''], call, 500);
    expect(call.mock.calls.map(([b]) => b.length)).toEqual([500, 500, 201]);
    expect(result.checked).toHaveLength(1201);
    expect(Object.keys(result.matches)).toHaveLength(120);
    expect(result.error).toBeNull();
  });

  it('keeps successful batches when one fails', async () => {
    const failure = new Error('boom');
    let n = 0;
    const result = await matchInBatches(
      ['a', 'b', 'c'],
      async (batch) => {
        n += 1;
        if (n === 2) throw failure;
        return batch.map((p) => ({
          phoneE164: p,
          personId: p,
          state: 'dormant' as const,
          displayName: null,
          avatarUrl: null,
        }));
      },
      1,
    );
    expect(result.checked).toEqual(['a', 'c']);
    expect(Object.keys(result.matches)).toEqual(['a', 'c']);
    expect(result.error).toBe(failure);
  });

  it('sends a few batches at a time and keeps the order (KD-97)', async () => {
    let open = 0;
    let most = 0;
    const call = async (batch: string[]) => {
      open += 1;
      most = Math.max(most, open);
      await new Promise((r) => setTimeout(r, batch[0] === 'a' ? 5 : 1));
      open -= 1;
      return [];
    };
    const phones = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const { checked } = await matchInBatches(phones, call, 1);
    expect(most).toBe(3);
    expect(checked).toEqual(phones);
  });

  it('chunks', () => {
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(chunk([], 2)).toEqual([]);
  });
});
