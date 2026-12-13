import { useLocaleStore } from '@/i18n';

import { RS } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = RS.list.title;
  for (const [locale, text] of [
    ['hi', 'नियम'],
    ['fr', 'Règles'],
    ['de', 'Regeln'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(RS.list.title).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(RS.list.title).toBe(en);
});
