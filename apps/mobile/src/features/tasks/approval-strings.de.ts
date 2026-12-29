import type { Translation } from '@/i18n/catalog';

import type { ApprovalStrings } from './approval-strings';

/** German. Missing keys fall back to English. */
export const de: Translation<ApprovalStrings> = {
  row: 'Freigabe',
  rowLabel: 'Freigabe: {value}',
  none: 'Keine Freigabe',
  you: 'Du',
  fromProject: '{name} · vom Projekt',
  same: 'Wie im Projekt',
  sameDetail: 'Zurzeit: {name}',
  people: 'Personen',
  cant: '{name} kann hier nichts freigeben. Das macht {owner}.',
  cantYou: '{name} kann hier nichts freigeben. Das machst du.',
  cantDetail: 'Kann noch nichts freigeben. Bis dahin macht es der Inhaber.',
  help: 'Nur diese Person kann die Aufgabe abschließen. Alle anderen fragen an, indem sie ihren Teil erledigen.',
  projectHelp:
    'Nur diese Person kann Aufgaben in diesem Projekt abschließen. Das gilt sofort für alle offenen Aufgaben. Eine Aufgabe kann eine eigene Person haben.',
  sameAccount: 'Wie in meinem Konto',
  fromAccount: 'Aus deinem Konto',
  accountHelp:
    'Nur diese Person kann Aufgaben abschließen, in allen deinen Projekten. Das gilt sofort für alle offenen Aufgaben. Ein Projekt oder eine Aufgabe kann eine eigene Person haben.',
  accountNote:
    'In deinen Projekten kann nur diese Person Aufgaben abschließen. Ein Projekt oder eine Aufgabe kann eine eigene haben.',
  accountPeople: 'Personen in deinen Projekten',
  notIn: '{name} ist nicht in {projects}. Dort gibst du frei, bis du die Person hinzufügst.',
  cantIn: '{name} kann in {projects} noch nichts freigeben. Das machst du.',
  more: '{n} weitere',
  waiting: 'Wartet auf Freigabe',
  asked: '{name} wurde um Freigabe gebeten.',
  askYou: 'Fertig: {names}. Ist die Aufgabe erledigt?',
  askYouPlain: 'Die Arbeit ist fertig. Ist die Aufgabe erledigt?',
  approve: 'Freigeben',
  sendBack: 'Zurückgeben',
  sentBack: '{name} hat dies zurückgegeben',
  sentBackYou: 'Du hast dies zurückgegeben',
  waits: 'Wartet auf die Freigabe von {name}.',
  only: 'Nur {name} kann dies abschließen.',
  sheet: {
    title: 'Was fehlt noch?',
    placeholder: 'Optional',
    note: 'Die Aufgabe ist wieder offen, und alle, die fertig waren, erfahren es.',
    confirm: 'Zurückgeben',
  },
  remove: {
    title: 'Freigabe entfernen?',
    task: 'Diese Aufgabe wartet auf Freigabe. Sie wird als erledigt markiert.',
    one: '{n} Aufgabe wartet auf Freigabe. Sie wird als erledigt markiert.',
    other: '{n} Aufgaben warten auf Freigabe. Sie werden als erledigt markiert.',
    any: 'Aufgaben, die auf Freigabe warten, werden als erledigt markiert.',
    confirm: 'Entfernen',
    cancel: 'Abbrechen',
  },
};
