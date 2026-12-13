import type { Translation } from '@/i18n/catalog';

import type { NumberChangeStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<NumberChangeStrings> = {
  title: '{name} hat eine neue Nummer',
  someone: 'Jemand',
  question: 'Was soll mit deinen Aufgaben passieren, die der alten Nummer zugewiesen sind?',
  keepTitle: 'So lassen',
  keepBody: 'Alte Aufgaben bleiben bei der alten Nummer. Neue nutzen die neue Nummer.',
  moveTitle: 'Meine Aufgaben zur neuen Nummer',
  moveBody: '{open} offene und {done} erledigte Aufgaben gehen an die neue Nummer.',
  onKaryavali: '{name} ist mit dieser Nummer bei Karyavali.',
  confirm: 'Bestätigen',
  later: 'Später entscheiden',
  done: 'Fertig',
  step: '{n} von {m}',
  moving: '{n} Aufgaben werden übertragen…',
  moved: '{n} Aufgaben an die neue Nummer von {name} übertragen.',
  offline: 'Wird abgeschlossen, sobald du online bist.',
  failed: 'Aufgaben konnten nicht übertragen werden. Versuch es noch mal.',
};
