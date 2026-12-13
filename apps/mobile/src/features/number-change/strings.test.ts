import { useLocaleStore } from '@/i18n';

import { NCS } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = NCS.confirm;
  for (const [locale, text] of [
    ['hi', 'पक्का करें'],
    ['fr', 'Confirmer'],
    ['de', 'Bestätigen'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(NCS.confirm).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(NCS.confirm).toBe(en);
});
