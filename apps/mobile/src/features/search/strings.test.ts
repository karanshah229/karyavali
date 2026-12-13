import { useLocaleStore } from '@/i18n';

import { searchStrings } from './strings';

afterEach(() => useLocaleStore.setState({ locale: 'en' }));

it('reads the active language', () => {
  const en = searchStrings.tasks;
  for (const [locale, text] of [
    ['hi', 'काम'],
    ['fr', 'Tâches'],
    ['de', 'Aufgaben'],
  ] as const) {
    useLocaleStore.setState({ locale });
    expect(searchStrings.tasks).toBe(text);
  }
  useLocaleStore.setState({ locale: 'en' });
  expect(searchStrings.tasks).toBe(en);
});
