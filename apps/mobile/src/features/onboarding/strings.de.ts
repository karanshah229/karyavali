import type { Translation } from '@/i18n/catalog';

import type { OnboardingStrings } from './strings';

export const de: Translation<OnboardingStrings> = {
  intro: {
    skip: 'Überspringen',
    next: 'Weiter',
    getStarted: 'Los geht’s',
    skipLabel: 'Einführung überspringen',
    position: 'Karte {n} von {total}',
    announce: '{title}. Karte {n} von {total}',
    language: {
      title: 'Wähle deine Sprache',
      body: 'Du kannst sie jederzeit unter Einstellungen → Sprache ändern.',
    },
    cards: {
      myTasks: {
        title: 'Meine Aufgaben',
        body: 'Deine zugewiesenen Aufgaben aus allen Projekten in einer Liste, nach Fälligkeit. Die Tabs unten führen zu Projekte, Suche, Eingang und Einstellungen.',
      },
      projects: {
        title: 'Projekte und Status',
        body: 'Jede Aufgabe in einem Projekt hat einen Status. Projekte öffnen in der Listenansicht; die Board-Ansicht mit einer Spalte pro Status wählst du im ⋯-Menü.',
      },
      newTask: {
        title: 'Neue Aufgaben speichern beim Tippen',
        body: 'Tippe auf + und gib der Aufgabe einen Titel; sie wird gespeichert, sobald du kurz innehältst. Füge nach Wunsch Projekt, Zuständige oder Fälligkeit hinzu. Es gibt keinen Speichern-Button.',
      },
      find: {
        title: 'Suchen, filtern und sortieren',
        body: 'Listen haben eine Leiste: ein Suchfeld, einen Filter und eine Sortierung. Deine gespeicherten Filter stehen oben im Filterblatt.',
      },
      people: {
        title: 'Mit deinen Leuten teilen',
        body: 'Füge Personen aus deinen Kontakten zu einem Projekt hinzu oder weise ihnen eine Aufgabe zu. Teile eine Aufgabe auf WhatsApp.',
      },
    },
  },
  language: {
    title: 'Sprache',
    row: 'Sprache',
    footer:
      'Namen, die du Status, Tags und Vorlagen gibst, bleiben so, wie du sie geschrieben hast.',
  },
  replayIntro: 'Einführung wiederholen',
};
