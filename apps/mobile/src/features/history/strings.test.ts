import { useLocaleStore } from '@/i18n';

import { historyStrings } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = historyStrings.title;
  for (const [locale, text] of [
    ['hi', 'इतिहास'],
    ['fr', 'Historique'],
    ['de', 'Verlauf'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(historyStrings.title).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(historyStrings.title).toBe(en);
});
