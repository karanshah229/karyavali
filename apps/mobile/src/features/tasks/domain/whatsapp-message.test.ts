import {
  buildShareMessage,
  descriptionExcerpt,
  genericMessage,
  joinNames,
  messageFor,
  sequenceCurrent,
  sequenceProgress,
  sequenceReducer,
  startSequence,
  taskDeepLink,
  whatsAppUrl,
  withSubtasksThatFit,
  type ShareTaskInfo,
} from './whatsapp-message';

const task: ShareTaskInfo = {
  title: 'Buy router',
  shortId: 'HOME-12',
  projectName: 'Home setup',
  dueText: 'Fri 5 Dec',
  priorityLabel: 'High',
  statusName: 'In progress',
  description: 'Get the dual-band one, under 5k',
  blockedBy: [],
};
const link = taskDeepLink('p1', 't1');
const people = [
  { personId: 'amit', name: 'Amit' },
  { personId: 'rajesh', name: 'Rajesh' },
  { personId: 'me', name: 'Karan' },
];

describe('whatsapp message', () => {
  it('matches the whatsapp-share.md format for a member', () => {
    const msg = messageFor(
      task,
      { personId: 'rajesh', name: 'Rajesh', phoneE164: '+919000000001', dormant: false },
      people,
      link,
    );
    expect(msg).toBe(
      [
        'Hi Rajesh,',
        '',
        '*Buy router*  (HOME-12)',
        'Project: Home setup',
        'Due: Fri 5 Dec  ·  Priority: High',
        'Status: In progress',
        'Also assigned: Amit, Karan',
        '',
        '"Get the dual-band one, under 5k"',
        '',
        'Open in Karyavali: https://karyavali-dev.web.app/project/p1/task/t1',
      ].join('\n'),
    );
  });

  it('gives dormant people the install line', () => {
    const msg = messageFor(
      task,
      { personId: 'rajesh', name: 'Rajesh', phoneE164: '+919000000001', dormant: true },
      people,
      link,
    );
    expect(msg.endsWith('Get Karyavali and sign in with this number to see it: ')).toBe(false);
    expect(msg).toMatch(/Get Karyavali and sign in with this number to see it: https:\/\//);
  });

  it('leaves out empty lines and the greeting in the generic message', () => {
    const msg = genericMessage(
      {
        ...task,
        shortId: null,
        dueText: null,
        priorityLabel: null,
        description: '',
        blockedBy: ['Configure network'],
      },
      [],
      link,
    );
    expect(msg).toBe(
      [
        '*Buy router*',
        'Project: Home setup',
        'Status: In progress',
        'Blocked by: Configure network',
        '',
        'Open in Karyavali: https://karyavali-dev.web.app/project/p1/task/t1',
      ].join('\n'),
    );
  });

  it('keeps only one of due and priority when the other is missing', () => {
    const msg = buildShareMessage(
      { ...task, dueText: null },
      { greetingName: null, alsoAssigned: [], lastLine: 'x' },
    );
    expect(msg).toContain('\nPriority: High\n');
  });

  it('cuts the description at a word boundary', () => {
    const long = 'word '.repeat(40);
    const out = descriptionExcerpt(long) ?? '';
    expect(out.endsWith('word…')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(121);
    expect(descriptionExcerpt('**Bold** _it_')).toBe('Bold it');
    expect(descriptionExcerpt('  ')).toBeNull();
  });

  it('builds wa.me links with digits only', () => {
    expect(whatsAppUrl('a b&c', '+91 90000 00001')).toBe(
      'https://wa.me/919000000001?text=a%20b%26c',
    );
    expect(whatsAppUrl('hi')).toBe('https://wa.me/?text=hi');
  });

  it('joins names', () => {
    expect(joinNames(['Amit'])).toBe('Amit');
    expect(joinNames(['Amit', 'Rajesh'])).toBe('Amit and Rajesh');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
  });
});

describe('share sequence', () => {
  it('opens, returns, offers next, skips and finishes', () => {
    let s = startSequence(['amit', 'rajesh', 'priya']);
    expect(s.phase).toBe('away');
    expect(sequenceCurrent(s)).toBe('amit');
    s = sequenceReducer(s, { type: 'returned' });
    expect(s.phase).toBe('next');
    expect(sequenceCurrent(s)).toBe('rajesh');
    expect(sequenceProgress(s)).toBe('1 of 3 sent');
    s = sequenceReducer(s, { type: 'skip' });
    expect(sequenceCurrent(s)).toBe('priya');
    s = sequenceReducer(s, { type: 'opened' });
    expect(s.phase).toBe('away');
    s = sequenceReducer(s, { type: 'returned' });
    expect(s.phase).toBe('done');
    expect(s.opened).toEqual(['amit', 'priya']);
    expect(sequenceReducer(s, { type: 'returned' })).toBe(s);
  });

  it('ignores a return while waiting and a skip while away', () => {
    let s = startSequence(['amit', 'rajesh']);
    expect(sequenceReducer(s, { type: 'skip' })).toBe(s);
    s = sequenceReducer(s, { type: 'returned' });
    expect(sequenceReducer(s, { type: 'returned' })).toBe(s);
    expect(startSequence([]).phase).toBe('done');
    const failed = sequenceReducer(startSequence(['amit']), { type: 'failed' });
    expect(failed.phase).toBe('next');
    expect(sequenceCurrent(failed)).toBe('amit');
  });
});

describe('open subtasks (KD-98)', () => {
  const lineOf = (t: ShareTaskInfo) =>
    genericMessage(t, [], link)
      .split('\n')
      .find((l) => l.startsWith('Subtasks: ')) ?? null;
  const many = Array.from({ length: 13 }, (_, i) => `Part ${i + 1}`);

  it('names them on one line, and has no line without them', () => {
    expect(lineOf({ ...task, subtasks: ['Compare\nprices', 'Order {title}'] })).toBe(
      'Subtasks: Compare prices, Order {title}',
    );
    expect(lineOf({ ...task, subtasks: [] })).toBeNull();
    expect(lineOf(task)).toBeNull();
  });

  it('counts what a long list leaves out', () => {
    expect(lineOf({ ...task, subtasks: many })).toBe(
      `Subtasks: ${many.slice(0, 10).join(', ')} and 3 more`,
    );
    const long = ['a', 'b', 'c'].map((c) => c.repeat(200));
    expect(lineOf({ ...task, subtasks: long })).toBe(`Subtasks: ${long[0]} and 2 more`);
  });

  it('names fewer when the link would be too long, but always one', () => {
    const hindi = { ...task, subtasks: many.map(() => 'दुकान से सामान लाना है') };
    const size = (t: ShareTaskInfo) => whatsAppUrl(genericMessage(t, people, link)).length;
    expect(size(hindi)).toBeGreaterThan(1900);
    const fitted = withSubtasksThatFit(hindi, size, 1900);
    expect(size(fitted)).toBeLessThanOrEqual(1900);
    expect(lineOf(fitted)).toMatch(/ and \d+ more$/);
    expect(withSubtasksThatFit(hindi, size, 10).subtasksShown).toBe(1);
    const short = { ...task, subtasks: ['Order it'] };
    expect(withSubtasksThatFit(short, size, 1900)).toBe(short);
  });
});
