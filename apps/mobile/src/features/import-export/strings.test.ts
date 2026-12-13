import { useLocaleStore } from '@/i18n';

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
