import { describe, expect, it } from 'vitest';
import {
  DIGEST_TEXT,
  LOCALES,
  digestCounts,
  digestExcerpt,
  digestPushText,
  digestSentence,
  fillTemplate,
  isLocale,
  placeholdersOf,
  pluralCategory,
  pluralText,
  resolveLocale,
  type DigestContent,
  type PluralForms,
} from '../src';

const content: DigestContent = {
  dateKey: '2026-12-05',
  dueToday: 3,
  overdue: 1,
  approvals: 0,
  updates: 5,
  overdueTitles: ['Pay rent'],
  todayTitles: ['Call electrician', 'Buy router', 'Fix tap'],
  approvalTitles: [],
  empty: false,
};

describe('locale contract (D16)', () => {
  it('accepts the four app languages only', () => {
    expect(LOCALES).toEqual(['en', 'hi', 'fr', 'de']);
    expect(isLocale('hi')).toBe(true);
    expect(isLocale('hi-IN')).toBe(false);
    expect(isLocale('es')).toBe(false);
  });

  it('resolves device tags and junk, English by default', () => {
    expect(resolveLocale('hi-IN')).toBe('hi');
    expect(resolveLocale('FR')).toBe('fr');
    expect(resolveLocale('de_AT')).toBe('de');
    expect(resolveLocale('es-ES')).toBe('en');
    expect(resolveLocale(null)).toBe('en');
    expect(resolveLocale(42)).toBe('en');
  });

  it('plural categories follow CLDR', () => {
    expect(pluralCategory('en', 1)).toBe('one');
    expect(pluralCategory('en', 0)).toBe('other');
    expect(pluralCategory('de', 1)).toBe('one');
    expect(pluralCategory('de', 2)).toBe('other');
    expect(pluralCategory('fr', 0)).toBe('one');
    expect(pluralCategory('fr', 1)).toBe('one');
    expect(pluralCategory('fr', 2)).toBe('other');
    expect(pluralCategory('hi', 0)).toBe('one');
    expect(pluralCategory('hi', 5)).toBe('other');
  });

  it('plural rules work without Intl.PluralRules (older Hermes)', () => {
    const intl = globalThis.Intl as { PluralRules?: unknown };
    const saved = intl.PluralRules;
    intl.PluralRules = undefined;
    try {
      expect(pluralCategory('en', 1)).toBe('one');
      expect(pluralCategory('en', 0)).toBe('other');
      expect(pluralCategory('fr', 0)).toBe('one');
      expect(pluralCategory('hi', 1)).toBe('one');
      expect(pluralCategory('de', 3)).toBe('other');
    } finally {
      intl.PluralRules = saved;
    }
  });

  it('fills templates and plural forms', () => {
    expect(fillTemplate('{a} and {b}', { a: 1 })).toBe('1 and {b}');
    const forms: PluralForms = { one: '{n} task', other: '{n} tasks' };
    expect(pluralText('en', 1, forms)).toBe('1 task');
    expect(pluralText('en', 0, forms)).toBe('0 tasks');
    expect(pluralText('fr', 0, { one: '{n} tâche', other: '{n} tâches' })).toBe('0 tâche');
    expect(pluralText('de', 2, { other: '{n} Aufgaben' })).toBe('2 Aufgaben');
    expect(placeholdersOf('{b} {a} {b}')).toEqual(['a', 'b']);
  });
});

describe('daily summary text per language', () => {
  it('English is unchanged', () => {
    expect(digestCounts(content)).toBe('3 due today, 1 overdue, 5 updates yesterday');
    expect(digestSentence(content)).toBe('Your day: 3 due today, 1 overdue, 5 updates yesterday');
  });

  it('Hindi, French and German', () => {
    expect(digestPushText(content, 'hi')).toEqual({
      title: 'आज के 3 काम, 1 बकाया',
      body: 'Call electrician, Buy router और 2 अन्य',
    });
    expect(digestExcerpt(content, 'fr')).toBe(
      "En retard : Pay rent\nAujourd'hui : Call electrician, Buy router et 1 autre",
    );
    expect(digestPushText({ ...content, dueToday: 0, overdue: 0, updates: 1 }, 'de')).toEqual({
      title: '1 Änderung gestern',
      body: 'Öffne den Eingang, um alles zu sehen.',
    });
    expect(digestCounts({ dueToday: 0, overdue: 0, approvals: 0, updates: 2 }, 'fr')).toBe(
      '2 mises à jour hier',
    );
  });

  it('names what waits for approval, after the own tasks (KD-91)', () => {
    const c = { ...content, approvals: 2, approvalTitles: ['Paint', 'Clean'] };
    expect(digestCounts(c)).toBe('3 due today, 1 overdue, 2 to approve, 5 updates yesterday');
    expect(digestExcerpt(c)?.split('\n')).toEqual([
      'Overdue: Pay rent',
      'Today: Call electrician, Buy router and 1 more',
      'To approve: Paint and Clean',
    ]);
    const only = { ...c, dueToday: 0, overdue: 0, todayTitles: [], overdueTitles: [] };
    expect(digestPushText(only)).toEqual({ title: '2 to approve', body: 'Paint and Clean' });
    expect(digestPushText(only, 'de').title).toBe('2 freizugeben');
    expect(digestExcerpt(only, 'fr')).toBe('À approuver : Paint et Clean');
    expect(digestCounts(only, 'hi')).toBe('2 मंज़ूरी के लिए, कल के 5 अपडेट');
  });

  it('every language has every text with the same placeholders', () => {
    const flat = (v: string | PluralForms): string[] =>
      typeof v === 'string' ? [v] : Object.values(v).filter((x): x is string => !!x);
    for (const locale of LOCALES) {
      for (const key of Object.keys(DIGEST_TEXT.en) as (keyof (typeof DIGEST_TEXT)['en'])[]) {
        // `{n}` may be left out of a form ("1 Änderung" style wording); every other one must match.
        const noN = (xs: string[]) => xs.filter((p) => p !== 'n');
        const want = noN(placeholdersOf(flat(DIGEST_TEXT.en[key]).join(' ')));
        for (const form of flat(DIGEST_TEXT[locale][key]))
          expect(noN(placeholdersOf(form)), `${locale}.${key}`).toEqual(want);
      }
    }
  });
});
