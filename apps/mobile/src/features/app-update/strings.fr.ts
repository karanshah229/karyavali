import type { Translation } from '@/i18n/catalog';

import type { UpdateStrings } from './strings';

/** French ("vous"). Missing keys fall back to English. */
export const fr: Translation<UpdateStrings> = {
  title: 'Mise à jour prête',
  body: 'Cette mise à jour corrige un problème important. Le redémarrage prend quelques secondes.',
  restart: 'Redémarrer maintenant',
  later: 'Plus tard',
};
