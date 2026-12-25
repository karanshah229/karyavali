import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** "Update ready" sheet (KD-67, ux-spec 12.17). */
const en = {
  title: 'Update ready',
  body: 'This update fixes an important problem. Restarting takes a few seconds.',
  restart: 'Restart now',
  later: 'Later',
} as const;

export type UpdateStrings = typeof en;
export const US = defineStrings('app-update', en, { hi, fr, de });
