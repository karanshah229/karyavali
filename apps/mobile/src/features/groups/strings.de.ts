import type { Translation } from '@/i18n/catalog';

import type { GroupsStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<GroupsStrings> = {
  row: 'Gruppen',
  title: 'Gruppen',
  new: 'Neu',
  newLabel: 'Neue Gruppe',
  people: '{n} Personen',
  peopleOne: '{n} Person',
  rename: 'Umbenennen',
  renameTitle: 'Gruppe umbenennen',
  save: 'Speichern',
  cancel: 'Abbrechen',
  delete: 'Löschen',
  emptyTitle: 'Noch keine Gruppen',
  emptyBody: 'Erstelle eine Gruppe wie Familie oder WG, um alle auf einmal hinzuzufügen.',
  emptyAction: 'Neue Gruppe',
  rowLabel: '{name}, {people}',
  name: 'Name',
  nameLabel: 'Gruppenname',
  nameRequired: 'Eine Gruppe braucht einen Namen.',
  done: 'Fertig',
  nameReverted: 'Eine Gruppe braucht einen Namen. Sie heißt wieder {name}.',
  removeTitle: '{name} aus dieser Gruppe entfernen?',
  removeBody: 'Die Person bleibt in deinen Projekten und Aufgaben.',
  add: 'Hinzufügen',
  addLabel: 'Personen hinzufügen',
  addPeople: 'Personen hinzufügen',
  peopleSection: 'Personen · {n}',
  noOne: 'Noch niemand in dieser Gruppe.',
  remove: 'Entfernen',
  removeFromGroup: 'Aus Gruppe entfernen',
  footnote:
    'Nur du siehst diese Gruppe. Fügst du sie einer Aufgabe oder einem Projekt hinzu, kommt jede Person dazu.',
  deleteGroup: 'Gruppe löschen',
  deleteTitle: '{group} löschen?',
  deleteBody: 'Die Personen bleiben in deinen Projekten und Aufgaben.',
  unavailable: 'Diese Gruppe wurde gelöscht.',
  notAdded:
    '{n} Personen konnten nicht hinzugefügt werden. Füge sie erneut hinzu, wenn du online bist.',
  notAddedOne:
    '{n} Person konnte nicht hinzugefügt werden. Füge sie erneut hinzu, wenn du online bist.',
  picker: {
    section: 'Gruppen',
    showAll: 'Alle {n} anzeigen',
    groupName: 'Gruppenname',
    create: 'Erstellen',
    add: 'Hinzufügen',
    newTitle: 'Neue Gruppe',
    addTitle: 'Personen hinzufügen',
    limit: 'Bis zu 50 Personen pro Gruppe.',
    assignLimit: '{group} hat {n} Personen. Bis zu 10 Personen können zuständig sein.',
    rowLabel: '{name}, {people}, {n} ausgewählt',
  },
};
