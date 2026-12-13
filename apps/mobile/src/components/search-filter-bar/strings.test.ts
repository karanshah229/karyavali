import { useLocaleStore } from '@/i18n';

import { SFB } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = SFB.filter;
  for (const [locale, text] of [
    ['hi', 'फ़िल्टर'],
    ['fr', 'Filtrer'],
    ['de', 'Filter'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(SFB.filter).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(SFB.filter).toBe(en);
});
