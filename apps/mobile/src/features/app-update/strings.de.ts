import type { Translation } from '@/i18n/catalog';

import type { UpdateStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<UpdateStrings> = {
  title: 'Update bereit',
  body: 'Dieses Update behebt ein wichtiges Problem. Der Neustart dauert ein paar Sekunden.',
  restart: 'Jetzt neu starten',
  later: 'Später',
};
