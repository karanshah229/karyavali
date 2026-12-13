import { useLocaleStore } from '@/i18n/locale';

import { eventSentences, type HistoryEvent, type SentenceContext } from './history-sentences';

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

const ctx: SentenceContext = {
  viewerId: 'me',
  nameOf: () => null,
  columns: [],
  tags: {},
  nowMs: new Date(2026, 10, 29, 15).getTime(),
};

const weekly = {
  freq: 'weekly',
  interval: 1,
  byWeekday: ['fri'],
  monthMode: 'day',
  ends: { type: 'never' },
  basis: 'due',
  tz: 'Asia/Kolkata',
  anchor: { day: 4, month: 12, week: 1, weekday: 'fri' },
};

const ev = (over: Partial<HistoryEvent>): HistoryEvent => ({
  id: 'e1',
  atMs: ctx.nowMs - 60_000,
  actorId: 'me',
  actorKind: 'user',
  type: 'recurrence_set',
  field: 'recurrence',
  old: null,
  new: weekly,
  meta: { summary: 'Every week on Friday' },
  ...over,
});
const text = (e: HistoryEvent) => eventSentences(e, ctx)[0]?.text;

describe('repeat History in the reader language (D16)', () => {
  it('rebuilds the repeat from the stored schedule', () => {
    expect(text(ev({}))).toBe('You set this to repeat every week on Friday');
    setLocale('de');
    expect(text(ev({ type: 'recurrence_changed' }))).toContain('jede Woche am Freitag');
    setLocale('hi');
    expect(text(ev({}))).toContain('हर हफ़्ते शुक्रवार को');
  });

  it("falls back to the server's summary when the schedule is missing", () => {
    setLocale('fr');
    expect(text(ev({ new: null }))).toContain('Every week on Friday');
  });
});
