import { act, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Text } from 'react-native';

import { myTasksStrings } from '@/features/my-tasks/strings';
import { NS } from '@/features/notifications/strings';
import { signOutBlocker } from '@/features/profile/domain/sign-out';

import { catalogInfo, defineStrings, mergeTranslation } from './catalog';
import { formatDate, plural } from './format';
import { fmt, S, useLocale, useLocaleStore } from './index';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en', languageTag: 'en-GB' }],
}));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });

afterEach(() => setLocale('en'));

describe('defineStrings', () => {
  const en = {
    a: 'A',
    nested: { b: 'B {x}', c: 'C' },
    list: [{ t: 'one' }, { t: 'two' }],
  } as const;
  const cat = defineStrings('test', en, {
    de: { a: 'Ä', nested: { b: 'Bß {x}' }, list: [{ t: 'eins' }] },
  });

  it('reads the active language and falls back to English per key', () => {
    expect(cat.a).toBe('A');
    setLocale('de');
    expect(cat.a).toBe('Ä');
    expect(cat.nested.b).toBe('Bß {x}');
    expect(cat.nested.c).toBe('C');
    expect(cat.list.map((x) => x.t)).toEqual(['eins', 'two']);
    expect(Object.keys(cat)).toEqual(['a', 'nested', 'list']);
    expect({ ...cat.nested }).toEqual({ b: 'Bß {x}', c: 'C' });
    setLocale('hi');
    expect(cat.a).toBe('A');
  });

  it('exposes its catalogue for the coverage check', () => {
    expect(catalogInfo(cat)?.id).toBe('test');
    expect(catalogInfo(en)).toBeUndefined();
  });

  it('keeps English for empty or wrongly typed translations', () => {
    expect(mergeTranslation({ a: 'A', b: 'B' }, { a: '', b: 3 })).toEqual({ a: 'A', b: 'B' });
  });
});

describe('app catalogues', () => {
  it('tabs, My Tasks and Notifications switch language', () => {
    setLocale('hi');
    expect(S.shell.tabs.myTasks).toBe('मेरे काम');
    expect(myTasksStrings.title).toBe('मेरे काम');
    setLocale('fr');
    expect(S.shell.tabs.settings).toBe('Réglages');
    expect(NS.digest.title).toBe('Résumé du jour');
    setLocale('de');
    expect(S.profile.title).toBe('Einstellungen');
    expect(fmt(S.shell.inboxUnreadLabel, { n: 3 })).toBe('Eingang, 3 ungelesen');
    // Untranslated sections stay English.
    expect(S.phone.title).toBe('Your phone number');
  });

  it('plurals follow the language (French and Hindi: 0 and 1 are singular)', () => {
    const forms = { one: '{n} tâche', other: '{n} tâches' };
    setLocale('fr');
    expect(plural(0, forms)).toBe('0 tâche');
    expect(plural(2, forms)).toBe('2 tâches');
    expect(signOutBlocker(true, 1)).toMatch(/^Vous avez 1 modification /);
    setLocale('en');
    expect(plural(0, { one: '{n} task', other: '{n} tasks' })).toBe('0 tasks');
    expect(signOutBlocker(true, 2)).toMatch(/^You have 2 changes /);
  });

  it('dates use the language (device tag when it matches)', () => {
    const d = new Date(2026, 11, 5);
    expect(formatDate(d, { day: 'numeric', month: 'long' })).toBe('5 December');
    setLocale('de');
    expect(formatDate(d, { day: 'numeric', month: 'long' })).toBe('5. Dezember');
  });

  it('components re-render when the language changes', async () => {
    function Probe() {
      useLocale();
      return <Text>{S.shell.tabs.search}</Text>;
    }
    await render(<Probe />);
    expect(screen.getByText('Search')).toBeTruthy();
    await act(async () => useLocaleStore.setState({ locale: 'de' }));
    expect(screen.getByText('Suche')).toBeTruthy();
  });
});
