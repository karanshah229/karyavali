import type { Translation } from '@/i18n/catalog';

import type { NumberChangeStrings } from './strings';

/** French ("vous"). Missing keys fall back to English. */
export const fr: Translation<NumberChangeStrings> = {
  title: '{name} a un nouveau numéro',
  someone: "Quelqu'un",
  question: "Que faire des tâches que vous avez créées et assignées à l'ancien numéro ?",
  keepTitle: 'Ne rien changer',
  keepBody: "Les tâches passées restent sur l'ancien numéro. Les nouvelles utilisent le nouveau.",
  moveTitle: 'Passer mes tâches au nouveau numéro',
  moveBody: '{open} tâches ouvertes et {done} terminées passeront au nouveau numéro.',
  onKaryavali: '{name} est sur Karyavali avec ce numéro.',
  confirm: 'Confirmer',
  later: 'Décider plus tard',
  done: 'OK',
  step: '{n} sur {m}',
  moving: 'Transfert de {n} tâches…',
  moved: '{n} tâches passées au nouveau numéro de {name}.',
  offline: 'Se terminera une fois en ligne.',
  failed: 'Impossible de transférer les tâches. Réessayez.',
};
