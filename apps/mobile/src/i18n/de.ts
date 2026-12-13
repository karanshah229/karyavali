import type { Translation } from './catalog';
import type { Strings } from './en';

/** German (informal "du"). Missing keys fall back to English; see .ai/engineering/i18n.md. */
export const de: Translation<Strings> = {
  common: {
    cancel: 'Abbrechen',
    done: 'Fertig',
    save: 'Speichern',
    add: 'Hinzufügen',
    tryAgain: 'Erneut versuchen',
    stillLoading: 'Wird geladen…',
    notOnKaryavali: 'Noch nicht bei Karyavali',
    you: 'Du',
  },
  session: {
    settingUp: 'Dein Konto wird eingerichtet…',
    failedTitle: 'Anmeldung nicht abgeschlossen',
    failedBody: 'Prüfe deine Verbindung und versuche es erneut.',
    retry: 'Erneut versuchen',
    signOut: 'Abmelden',
  },
  shell: {
    offline: 'Offline · Änderungen sind auf diesem Handy gespeichert',
    offlineLabel: 'Offline. Änderungen sind auf diesem Handy gespeichert.',
    // Short tab labels: five tabs share the bar, also at 200 % text (tab-label.ts).
    tabs: {
      myTasks: 'Aufgaben',
      projects: 'Projekte',
      search: 'Suche',
      inbox: 'Eingang',
      settings: 'Einstellungen',
    },
    inboxUnreadLabel: 'Eingang, {n} ungelesen',
  },
  myTasks: { emptyTitle: 'Noch nichts hier', emptyBody: 'Deine Aufgaben erscheinen hier.' },
  projects: {
    emptyTitle: 'Noch keine Projekte',
    emptyBody: 'Projekte erscheinen hier.',
    updated: 'Aktualisiert {time}',
    loading: 'Projekte werden geladen',
  },
  search: {
    emptyTitle: 'Aufgaben suchen',
    emptyBody: 'Finde Aufgaben und Projekte auf diesem Handy.',
  },
  profile: {
    title: 'Einstellungen',
    general: 'Allgemein',
    people: 'Personen',
    contactsOn: 'Kontakte: An',
    contactsOff: 'Kontakte: Aus',
    contactsLimited: 'Kontakte: Eingeschränkt',
    appearance: 'Darstellung',
    about: 'Über Karyavali',
    signOut: 'Abmelden',
    signOutTitle: 'Abmelden?',
    signOutBody:
      'Deine Aufgaben werden von diesem Handy entfernt. In deinem Konto bleiben sie sicher.',
    signOutOffline: 'Verbinde dich mit dem Internet, um dich abzumelden.',
    signOutPending:
      'Du hast {n} Änderungen, die noch nicht synchronisiert sind. Geh online und melde dich dann ab.',
    signOutPendingOne:
      'Du hast 1 Änderung, die noch nicht synchronisiert ist. Geh online und melde dich dann ab.',
    editProfileLabel: 'Profil bearbeiten, {name}',
    photoFailedBadge: 'Foto nicht hochgeladen',
  },
  editProfile: {
    title: 'Profil bearbeiten',
    phone: 'Telefonnummer',
    phoneFootnote: 'Für eine andere Nummer meldest du dich ab und mit der neuen Nummer an.',
    photoFailed: 'Foto nicht hochgeladen. Versuche es erneut.',
    saveFailed: 'Profil konnte nicht gespeichert werden. Versuche es erneut.',
  },
  appearance: { title: 'Darstellung', system: 'System', light: 'Hell', dark: 'Dunkel' },
  about: {
    title: 'Über',
    version: 'Version {version} ({build})',
    sourceCode: 'Quellcode',
    privacy: 'Datenschutz',
    terms: 'Nutzungsbedingungen',
    footer: 'Mit Sorgfalt gemacht. MIT-Lizenz.',
  },
};
