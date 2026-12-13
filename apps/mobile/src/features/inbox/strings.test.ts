import { useLocaleStore } from '@/i18n';

import { IS } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = IS.title;
  for (const [locale, text] of [
    ['hi', 'इनबॉक्स'],
    ['fr', 'Réception'],
    ['de', 'Eingang'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(IS.title).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(IS.title).toBe(en);
});
