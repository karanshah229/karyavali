import type { Translation } from '@/i18n/catalog';

import type { MyTasksStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<MyTasksStrings> = {
  title: 'Meine Aufgaben',
  sections: {
    pinned: 'Angeheftet',
    overdue: 'Überfällig',
    today: 'Heute',
    upcoming: 'Demnächst',
    noDate: 'Ohne Fälligkeit',
  },
  sectionLabel: '{title}, {n} Aufgaben',
  sectionLabelOne: '{title}, 1 Aufgabe',
  completedToday: 'Heute erledigt',
  waiting: 'Wartet auf andere',
  firstRunTitle: 'Erste Aufgabe hinzufügen',
  firstRunBody:
    'Aufgaben, die dir zugewiesen sind, und deine persönlichen Aufgaben erscheinen hier.',
  firstRunButton: 'Erste Aufgabe hinzufügen',
  allDoneTitle: 'Alles erledigt',
  allDoneBody: 'Nichts mehr zu tun. Genieß es.',
  noneCreated: 'Du hast keine offenen Aufgaben erstellt.',
  noneFromOthers: 'Keine offenen Aufgaben, die jemand anderes erstellt hat.',
  noneToApprove: 'Nichts wartet auf deine Freigabe.',
  searchPlaceholder: 'Meine Aufgaben durchsuchen',
  searchLabel: 'In Meine Aufgaben suchen',
  noMatchTitle: 'Keine passenden Aufgaben',
  noMatchBody: 'Versuche ein anderes Wort oder leere die Suche.',
  completedTitle: 'Erledigt',
  sectionExpandHint: 'Zeigt die Aufgaben',
  sectionCollapseHint: 'Blendet die Aufgaben aus',
  options: {
    show: 'Anzeigen',
    mine: 'Meine',
    created: 'Von mir erstellt',
    notCreated: 'Nicht von mir erstellt',
    toApprove: 'Wartet auf meine Freigabe',
    byDue: 'Nach Fälligkeit',
    byProject: 'Nach Projekt',
    due: 'Fälligkeit',
    priority: 'Priorität',
    hideCompleted: 'Erledigte ausblenden',
  },
  row: {
    overdue: 'überfällig',
    due: 'Fällig {date}',
    priority: 'Priorität {p}',
    tags: 'Tags {list}',
    pinned: 'Angeheftet',
    subtasks: '{n} von {m} Checklistenpunkten erledigt',
    hint: 'Zum Öffnen doppelt tippen.',
    actions: { complete: 'Erledigen', reopen: 'Wieder öffnen', open: 'Öffnen' },
  },
  completedAnnouncement: 'Erledigt',
  reopenedAnnouncement: 'Wieder geöffnet',
};
