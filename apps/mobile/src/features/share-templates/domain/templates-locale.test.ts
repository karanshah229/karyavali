import { useLocaleStore } from '@/i18n';

import { STS } from '../strings';
import { previewTask, templateOptions } from './templates';

jest.mock('expo-localization', () => ({ getLocales: () => [] }));

const setLocale = (l: 'en' | 'hi' | 'fr' | 'de') => useLocaleStore.setState({ locale: l });
afterEach(() => setLocale('en'));

describe('WhatsApp templates in every language (D16)', () => {
  it('translates strings and built-ins; own templates stay as written', () => {
    const own = [{ id: 'x', name: 'Mein Text', body: 'Hi {name}' }];
    setLocale('hi');
    expect(STS.title).toBe('WhatsApp टेम्पलेट');
    expect(templateOptions(own).map((o) => o.name)).toEqual([
      'विस्तृत',
      'छोटा',
      'याद दिलाना',
      'Mein Text',
    ]);
    setLocale('fr');
    expect(STS.copy).toBe('Faire une copie');
    expect(templateOptions([])[0]?.body).toMatch(/^Bonjour \{name\},/);
    setLocale('de');
    expect(templateOptions([])[2]?.name).toBe('Erinnerung');
    expect(previewTask().info.title).toBe('Router kaufen');
    expect(previewTask().info.dueText).toMatch(/Fr\.?, 5\. Dez/);
  });
});
