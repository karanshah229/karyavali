import { useLocaleStore } from '@/i18n';

import { MS } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = MS.members.title;
  for (const [locale, text] of [
    ['hi', 'सदस्य'],
    ['fr', 'Membres'],
    ['de', 'Mitglieder'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(MS.members.title).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(MS.members.title).toBe(en);
});
