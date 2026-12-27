import type { Translation } from '@/i18n/catalog';

import type { NotificationStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<NotificationStrings> = {
  title: 'Benachrichtigungen',
  profileRow: 'Benachrichtigungen',
  on: 'An',
  off: 'Aus',
  card: {
    askTitle: 'Benachrichtigt werden',
    askBody: 'Erfahre von Zuweisungen, Erwähnungen und Antworten.',
    askButton: 'Benachrichtigungen aktivieren',
    deniedTitle: 'Benachrichtigungen sind aus',
    deniedBody:
      'Aktiviere sie in den Einstellungen, um von Zuweisungen und Erwähnungen zu erfahren.',
    deniedButton: 'Einstellungen öffnen',
  },
  pushSection: 'Push-Benachrichtigungen',
  toggles: {
    assignments: {
      title: 'Zuweisungen',
      subtitle: 'Wenn dir jemand eine Aufgabe zuweist oder dich zu einem Projekt hinzufügt',
    },
    mentions: {
      title: 'Erwähnungen und Antworten',
      subtitle: 'Wenn dich jemand @erwähnt oder auf deinen Kommentar antwortet',
    },
    comments: {
      title: 'Kommentare',
      subtitle:
        'Neue Kommentare zu Aufgaben, die dir zugewiesen sind, die du erstellt oder kommentiert hast',
    },
    status: {
      title: 'Statusänderungen',
      subtitle: 'Wenn diese Aufgaben in einen anderen Status wechseln',
    },
    reminders: {
      title: 'Erinnerungen an Fälligkeit',
      subtitle: 'Und wenn dich jemand an eine Aufgabe erinnert',
    },
  },
  remindersSection: 'Erinnerungen',
  remindMe: 'Erinnern',
  leads: { at_time: 'Zur Fälligkeit', '1h': '1 Stunde vorher', '1d': '1 Tag vorher' },
  remindersFootnote:
    'Aufgaben ohne Uhrzeit werden am Fälligkeitstag um {time} erinnert (mit „1 Tag vorher“ am Vortag).',
  moreSettings: 'Weitere Einstellungen',
  digest: {
    section: 'Tagesübersicht',
    title: 'Tagesübersicht',
    subtitle: 'Jeden Morgen: was fällig ist, was überfällig ist und was sich gestern geändert hat',
    time: 'Uhrzeit',
    timeLabel: 'Uhrzeit der Tagesübersicht, {time}',
    footnote:
      'Entfällt an Tagen, an denen nichts fällig oder freizugeben ist und sich nichts geändert hat.',
    channel: 'Tagesübersicht',
  },
  footer: 'Alles erscheint weiterhin in deinem Eingang.',
  priming: {
    assignTitle: 'Benachrichtigen, wenn {name} antwortet?',
    assignTitleNoName: 'Benachrichtigen, wenn sie antworten?',
    inboxTitle: 'Benachrichtigen, wenn dir jemand eine Aufgabe zuweist?',
    body: 'Erfahre von Zuweisungen, Erwähnungen und Antworten.',
    turnOn: 'Benachrichtigungen aktivieren',
    notNow: 'Nicht jetzt',
  },
  channels: {
    assignments: 'Zuweisungen',
    mentions: 'Erwähnungen und Antworten',
    comments: 'Kommentare',
    status: 'Statusänderungen',
    reminders: 'Erinnerungen',
  },
};
