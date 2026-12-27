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
  dueText: null,
  link: taskDeepLink('p1', `t${n}`),
  assigneeIds: ['amit'],
  ...patch,
});
const amit: ShareRecipient = {
  personId: 'amit',
  name: 'Amit',
  phoneE164: '+919000000001',
  dormant: false,
};
const APP = 'https://example.test/app';
const list = (tasks: ShareListTask[], who: ShareRecipient | null = amit, max = 1900) =>
  shareListFor(tasks, who, max, APP);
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
