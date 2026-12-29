import { builtinShareTemplates } from '@karyavali/shared';

import { useLocaleStore } from '@/i18n';

import {
  SHARE_URL_MAX,
  shareListFor,
  shareListText,
  shareRecords,
  tasksByPerson,
  type ShareListTask,
} from './share-list';
import { taskDeepLink, whatsAppUrl, type ShareRecipient } from './whatsapp-message';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
  getCalendars: () => [{ firstWeekday: 2 }],
}));
afterEach(() => useLocaleStore.setState({ locale: 'en' }));

const task = (n: number, patch: Partial<ShareListTask> = {}): ShareListTask => ({
  projectId: 'p1',
  taskId: `t${n}`,
  title: `Task ${n}`,
  shortId: `HOME-${n}`,
  projectName: 'Home setup',
  dueText: null,
  priorityLabel: null,
  statusName: 'To do',
  description: null,
  blockedBy: [],
  link: taskDeepLink('p1', `t${n}`),
  assigneeIds: ['amit'],
  assigneeNames: [
    { personId: 'amit', name: 'Amit' },
    { personId: 'me', name: 'Karan' },
  ],
  ...patch,
});
const amit: ShareRecipient = {
  personId: 'amit',
  name: 'Amit',
  phoneE164: '+919000000001',
  dormant: false,
};
const APP = 'https://example.test/app';
const list = (
  tasks: ShareListTask[],
  who: ShareRecipient | null = amit,
  max = 1900,
  body: string | null = null,
) => shareListFor(tasks, who, max, { appLink: APP, body });
const urls = (l: ReturnType<typeof list>) =>
  l.stops.map((s) => whatsAppUrl(s.text, s.recipient?.phoneE164).length);

it('gives each person only their tasks, without the viewer', () => {
  const tasks = [
    task(1, { assigneeIds: ['amit', 'me'] }),
    task(2, { assigneeIds: ['rajesh', 'amit'] }),
    task(3, { assigneeIds: ['me'] }),
    task(4, { assigneeIds: [] }),
  ];
  const byPerson = tasksByPerson(tasks, 'me');
  expect([...byPerson.keys()]).toEqual(['amit', 'rajesh']);
  expect(byPerson.get('amit')?.map((t) => t.taskId)).toEqual(['t1', 't2']);
  expect(byPerson.get('rajesh')?.map((t) => t.taskId)).toEqual(['t2']);
});

it('writes a greeting, then title, due date and link per task', () => {
  const { stops, shortened } = list([task(1, { dueText: 'Fri 5 Dec' }), task(2)]);
  expect(shortened).toBe(false);
  expect(stops.map((s) => s.text)).toEqual([
    [
      'Hi Amit,',
      '',
      '2 tasks for you in Karyavali:',
      '',
      '1. *Task 1*',
      'Due: Fri 5 Dec',
      'https://karyavali-dev.web.app/project/p1/task/t1',
      '',
      '2. *Task 2*',
      'https://karyavali-dev.web.app/project/p1/task/t2',
    ].join('\n'),
  ]);
});

it('ends with the install line, without task links, for someone not on Karyavali yet', () => {
  const [stop] = list([task(1), task(2)], { ...amit, dormant: true }).stops;
  expect(stop?.text).toBe(
    [
      'Hi Amit,',
      '',
      '2 tasks for you in Karyavali:',
      '',
      '1. *Task 1*',
      '',
      '2. *Task 2*',
      '',
      `Get Karyavali and sign in with this number to see them: ${APP}`,
    ].join('\n'),
  );
});

it('has no greeting for any chat', () => {
  expect(shareListText([task(1)])).toMatch(/^1 task in Karyavali:\n\n1\. \*Task 1\*/);
});

it.each(['en', 'hi', 'fr', 'de'] as const)(
  'splits a long list into numbered messages that fit, with every task once (%s)',
  (locale) => {
    useLocaleStore.setState({ locale });
    const title = locale === 'hi' ? 'दुकान से सामान लाना है' : 'Pick up the parcel';
    const tasks = Array.from({ length: 120 }, (_, i) =>
      task(i + 1, { title: `${title} ${i + 1}`, dueText: 'Fri 5 Dec 9:00' }),
    );
    for (const who of [amit, { ...amit, dormant: true }, null]) {
      for (const max of Object.values(SHARE_URL_MAX)) {
        const l = list(tasks, who, max);
        expect(l.shortened).toBe(false);
        expect(l.stops.length).toBeGreaterThan(1);
        expect(Math.max(...urls(l))).toBeLessThanOrEqual(max);
        expect(l.stops.flatMap((s) => s.tasks)).toEqual(tasks);
        l.stops.forEach((s, i) => {
          expect(s.text).toContain(`(${i + 1}/${l.stops.length}):`);
          for (const t of s.tasks) expect(s.text).toContain(`*${t.title}*`);
        });
        expect(new Set(l.stops.map((s) => s.key)).size).toBe(l.stops.length);
      }
    }
  },
);

it('greets once and gives the install line once in a split list', () => {
  const tasks = Array.from({ length: 80 }, (_, i) => task(i + 1));
  const texts = list(tasks, { ...amit, dormant: true }).stops.map((s) => s.text);
  expect(texts.length).toBeGreaterThan(1);
  expect(texts.filter((t) => t.includes('Hi Amit,'))).toEqual([texts[0]]);
  expect(texts.filter((t) => t.includes(APP))).toEqual([texts[texts.length - 1]]);
});

it('shortens only a title that does not fit by itself, and keeps its link', () => {
  const l = list([task(1), task(2, { title: '🎉'.repeat(400) }), task(3)]);
  expect(l.shortened).toBe(true);
  expect(l.stops.flatMap((s) => s.tasks).map((t) => t.taskId)).toEqual(['t1', 't2', 't3']);
  expect(Math.max(...urls(l))).toBeLessThanOrEqual(1900);
  const all = l.stops.map((s) => s.text).join('\n');
  expect(all).toMatch(/2\. \*(🎉)+…\*/u);
  expect(all).toContain(task(2).link);
});

it('copes with line breaks and half an emoji in a title', () => {
  const [stop] = list([task(1, { title: 'Buy\nmilk \uD83C' })]).stops;
  expect(stop?.text).toContain('*Buy milk \uFFFD*');
  expect(() => whatsAppUrl(stop?.text ?? '')).not.toThrow();
});

it('records each task once with everyone it was opened for, and no chat without a person', () => {
  const rajesh = { ...amit, personId: 'rajesh', name: 'Rajesh' };
  const opened = [
    ...list([task(1), task(2)]).stops,
    ...list([task(2)], rajesh).stops,
    ...list([task(3)], null).stops,
  ];
  expect(shareRecords(opened)).toEqual([
    { projectId: 'p1', taskId: 't1', personIds: ['amit'] },
    { projectId: 'p1', taskId: 't2', personIds: ['amit', 'rajesh'] },
  ]);
});

describe('with a template (KD-98)', () => {
  const builtin = (id: string) =>
    builtinShareTemplates(useLocaleStore.getState().locale).find((t) => t.id === id)?.body ?? '';
  const textOf = (tasks: ShareListTask[], body: string, who: ShareRecipient | null = amit) =>
    shareListFor(tasks, who, Infinity, { appLink: APP, body }).stops[0]?.text;
  const link = (n: number) => `Open in Karyavali: ${task(n).link}`;

  it('greets once and writes every task with the template, each with its own project', () => {
    const tasks = [
      task(1, { dueText: 'Today', priorityLabel: 'High', blockedBy: ['Configure network'] }),
      task(2, { projectName: 'Shop', description: 'Two of them' }),
    ];
    expect(textOf(tasks, builtin('builtin_detailed'))).toBe(
      [
        'Hi Amit,',
        '',
        '2 tasks for you in Karyavali:',
        '',
        '1. *Task 1*  (HOME-1)',
        'Project: Home setup',
        'Due: Today  ·  Priority: High',
        'Status: To do',
        'Blocked by: Configure network',
        'Also assigned: Karan',
        '',
        link(1),
        '',
        '2. *Task 2*  (HOME-2)',
        'Project: Shop',
        'Status: To do',
        'Also assigned: Karan',
        '',
        '"Two of them"',
        '',
        link(2),
      ].join('\n'),
    );
  });

  it('has no greeting when the template has none', () => {
    expect(textOf([task(1)], builtin('builtin_short'))).toBe(
      `1 task for you in Karyavali:\n\n1. *Task 1*  (HOME-1)\n${link(1)}`,
    );
  });

  it('leaves the greeting out for any chat and names every assignee', () => {
    const text = shareListText([task(1)], builtin('builtin_detailed'));
    expect(text).toMatch(/^1 task in Karyavali:\n\n1\. \*Task 1\*/);
    expect(text).toContain('Also assigned: Amit, Karan');
  });

  it('gives someone not on Karyavali yet the install line once, only for a template with a link', () => {
    const who = { ...amit, dormant: true };
    const text = textOf([task(1), task(2)], builtin('builtin_reminder'), who);
    expect(text).not.toContain(task(1).link);
    expect(text?.split(APP)).toHaveLength(2);
    expect(text).toMatch(/see them: https:\/\/example\.test\/app$/);
    expect(textOf([task(1)], '{title}', who)).not.toContain(APP);
  });

  it('says closing words once and repeats a name that is in a sentence with the task', () => {
    expect(textOf([task(1), task(2)], 'Hi {name},\n{title}\n\nThanks!')).toBe(
      'Hi Amit,\n\n2 tasks for you in Karyavali:\n\n1. Task 1\n\n2. Task 2\n\nThanks!',
    );
    expect(textOf([task(1), task(2)], '{name}, please do {title}')).toBe(
      '2 tasks for you in Karyavali:\n\n1. Amit, please do Task 1\n\n2. Amit, please do Task 2',
    );
  });

  it('never loses a task the template says nothing about', () => {
    expect(textOf([task(1)], 'Call me, {name}')).toContain(`1. *Task 1*\n${task(1).link}`);
    const text = textOf([task(1, { dueText: 'Today' }), task(2)], 'Due: {due}');
    expect(text).toContain('1. Due: Today');
    expect(text).toContain('2. *Task 2*');
  });

  it.each(['en', 'hi', 'fr', 'de'] as const)(
    'splits between tasks, with one greeting and every task once (%s)',
    (locale) => {
      useLocaleStore.setState({ locale });
      const tasks = Array.from({ length: 120 }, (_, i) => task(i + 1));
      for (const { id, body } of builtinShareTemplates(locale)) {
        for (const who of [amit, { ...amit, dormant: true }, null]) {
          for (const max of Object.values(SHARE_URL_MAX)) {
            const l = list(tasks, who, max, body);
            expect(l.continued).toBe(false);
            expect(l.stops.length).toBeGreaterThan(1);
            expect(Math.max(...urls(l))).toBeLessThanOrEqual(max);
            expect(l.stops.flatMap((s) => s.tasks)).toEqual(tasks);
            l.stops.forEach((s, i) => {
              expect(s.text).toContain(`(${i + 1}/${l.stops.length}):`);
              for (const t of s.tasks) expect(s.text).toContain(`*${t.title}*`);
            });
            const greeted = l.stops.filter((s) => /Amit,$/m.test(s.text));
            expect(greeted).toHaveLength(who && id !== 'builtin_short' ? 1 : 0);
          }
        }
      }
    },
  );

  it('goes on in the next message only with a task too long by itself, and loses nothing', () => {
    useLocaleStore.setState({ locale: 'hi' });
    const long = task(2, {
      title: 'दुकान से सामान लाना है '.repeat(4).trim(),
      description: 'सब्ज़ी और फल भी ले आना '.repeat(5).trim(),
      dueText: 'आज',
    });
    const l = list([task(1), long, task(3)], amit, 1900, builtin('builtin_detailed'));
    expect(l.continued).toBe(true);
    expect(Math.max(...urls(l))).toBeLessThanOrEqual(1900);
    const all = l.stops.map((s) => s.text).join('\n');
    for (const part of [`*${long.title}*`, `"${long.description}"`, long.link])
      expect(all).toContain(part);
    for (const n of [1, 3])
      expect(l.stops.filter((s) => s.tasks.some((t) => t.taskId === `t${n}`))).toHaveLength(1);
    // In two messages, but one record with Amit once.
    expect(shareRecords(l.stops).map((r) => [r.taskId, r.personIds])).toEqual([
      ['t1', ['amit']],
      ['t2', ['amit']],
      ['t3', ['amit']],
    ]);
  });

  it('fits a template whose own words are longer than a message', () => {
    const words = 'नमस्ते सबको '.repeat(35).trim();
    for (const body of [`${words}\n\n{title}\n{link}`, `{title}\n{link}\n\n${words}`]) {
      const l = list([task(1), task(2)], amit, 1900, body);
      expect(Math.max(...urls(l))).toBeLessThanOrEqual(1900);
      const all = l.stops.map((s) => s.text).join('\n');
      expect(all.match(/नमस्ते/g)).toHaveLength(35);
      expect(all).toContain(task(1).link);
      expect(all).toContain(task(2).link);
    }
  });

  it('copes with half an emoji in a title or the notes', () => {
    const odd = task(1, { title: 'Milk \uD83C', description: 'Now \uD83C' });
    const [stop] = list([odd], amit, 1900, builtin('builtin_detailed')).stops;
    expect(() => whatsAppUrl(stop?.text ?? '')).not.toThrow();
  });
});
