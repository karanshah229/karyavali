import type { Translation } from '@/i18n/catalog';

import type { NudgeEveryoneStrings } from './nudge-everyone-strings';

/** German. Missing keys fall back to English. */
export const de: Translation<NudgeEveryoneStrings> = {
  menu: 'Alle erinnern',
  menuFor: {
    one: '{n} Person an offene Aufgaben erinnern',
    other: '{n} Personen an offene Aufgaben erinnern',
  },
  menuWhatsApp: {
    one: 'Über WhatsApp: {n} Person noch nicht bei Karyavali',
    other: 'Über WhatsApp: {n} Personen noch nicht bei Karyavali',
  },
  nothing: 'Keine offenen Aufgaben, an die erinnert werden kann',
  wait: 'Heute alle erinnert. Du kannst morgen wieder erinnern.',
  confirm: {
    title: '{people} an {tasks} erinnern?',
    people: { one: '{n} Person', other: '{n} Personen' },
    tasks: { one: '{n} offene Aufgabe', other: '{n} offene Aufgaben' },
    body: 'Jede Person bekommt für alle ihre Aufgaben eine einzige Erinnerung im Posteingang.',
    notOnApp: {
      one: '{n} Person, die noch nicht bei Karyavali ist, kann sie danach über WhatsApp bekommen.',
      other:
        '{n} Personen, die noch nicht bei Karyavali sind, können sie danach über WhatsApp bekommen.',
    },
    nudge: 'Erinnern',
    cancel: 'Abbrechen',
  },
  sent: { one: '{n} Person erinnert', other: '{n} Personen erinnert' },
  offer: {
    body: 'Noch nicht bei Karyavali: {names}. Per WhatsApp erinnern?',
    confirm: 'Über WhatsApp senden',
    cancel: 'Nicht jetzt',
  },
  whatsApp: {
    title: 'Über WhatsApp erinnern',
    tasks: { one: '{n} offene Aufgabe', other: '{n} offene Aufgaben' },
    noPhone: 'Keine Telefonnummer',
    opened: 'Gesendet',
    done: 'Fertig',
    message:
      'Hallo {name}, eine Erinnerung an deine offenen Aufgaben in *{project}*:\n{list}\n\n{link}',
    messageMixed: 'Hallo {name}, eine Erinnerung an deine offenen Aufgaben:\n{list}\n\n{link}',
    more: '…und {n} weitere',
  },
  offline: 'Verbinde dich mit dem Internet, um zu erinnern.',
  already: 'Du hast heute schon alle erinnert. Du kannst morgen wieder erinnern.',
  failed: 'Erinnern hat nicht geklappt. Versuch es noch mal.',
};
