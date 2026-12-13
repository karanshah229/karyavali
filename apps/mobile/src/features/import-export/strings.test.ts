import { plural, useLocaleStore } from '@/i18n';

import { IES } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = IES.p11.title;
  for (const [locale, text] of [
    ['hi', 'इंपोर्ट और एक्सपोर्ट'],
    ['fr', 'Import et export'],
    ['de', 'Import und Export'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(IES.p11.title).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(IES.p11.title).toBe(en);
});

it('counts one task in the singular in every language (Values step)', () => {
  const one = (): string =>
    plural(1, { one: IES.p13.valueCountOne, other: IES.p13.valueCount }, { value: 'Open' });
  const many = (): string =>
    plural(2, { one: IES.p13.valueCountOne, other: IES.p13.valueCount }, { value: 'Open' });
  expect(one()).toBe('Open · 1 task');
  expect(many()).toBe('Open · 2 tasks');
  for (const [locale, text] of [
    ['de', 'Open · 1 Aufgabe'],
    ['fr', 'Open · 1 tâche'],
    ['hi', 'Open · 1 काम'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(one()).toBe(text);
  }
});
