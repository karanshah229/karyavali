import type { Translation } from '@/i18n/catalog';

import type { OnboardingStrings } from './strings';

export const de: Translation<OnboardingStrings> = {
  setup: {
    next: 'Weiter',
    language: {
      title: 'Wähle deine Sprache',
      body: 'Du kannst sie jederzeit unter Einstellungen → Sprache ändern.',
    },
    contacts: {
      title: 'Finde Personen aus deinen Kontakten',
      body: 'Weise Personen, die du kennst, Aufgaben zu und sieh sie unter den Namen, die du verwendest.',
      points: [
        'Die Nummern deiner Kontakte werden an unseren Server gesendet, um zu prüfen, wer bei Karyavali ist. Nummern ohne Treffer werden nicht gespeichert.',
        'Bei Treffern werden Name und Nummer in deinem Konto gespeichert, damit die Web-App sie zeigen kann. Nur du siehst sie. Du kannst das unter Einstellungen → Personen ausschalten.',
      ],
    },
    notifications: {
      title: 'Erfahre, wenn du gebraucht wirst',
      body: 'Du wirst benachrichtigt, wenn dir jemand eine Aufgabe zuweist, dich erwähnt oder kommentiert, wenn sich ein Status ändert und wenn eine Aufgabe fällig ist.',
      points: [
        'Welche du bekommst, wählst du unter Einstellungen → Benachrichtigungen.',
        'Alles erscheint weiterhin in deinem Eingang.',
      ],
    },
  },
  language: {
    title: 'Sprache',
    row: 'Sprache',
    footer:
      'Namen, die du Status, Tags und Vorlagen gibst, bleiben so, wie du sie geschrieben hast.',
  },
};
