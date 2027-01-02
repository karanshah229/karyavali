import type { Translation } from '@/i18n/catalog';

import type { VoiceStrings } from './strings';

/** German (informal "du"). Missing keys fall back to English. */
export const de: Translation<VoiceStrings> = {
  record: 'Sprachnotiz aufnehmen',
  title: 'Sprachnotiz',
  from: 'Sprachnotiz von {name}',
  mine: 'Deine Sprachnotiz',
  withLength: 'Sprachnotiz, {length}',
  chip: 'Sprachnotiz · {length}',
  fileName: 'Sprachnotiz {date} {time}',
  time: {
    minutes: { one: '{n} Minute', other: '{n} Minuten' },
    seconds: { one: '{n} Sekunde', other: '{n} Sekunden' },
    of: '{at} von {length}',
  },
  ask: {
    body: 'Karyavali benutzt das Mikrofon nur, während du eine Sprachnotiz aufnimmst.',
    go: 'Weiter',
  },
  refused: {
    title: 'Mikrofon ist aus',
    body: 'Schalte das Mikrofon für Karyavali in den Einstellungen ein, um eine Sprachnotiz aufzunehmen.',
    openSettings: 'Einstellungen öffnen',
  },
  recording: {
    title: 'Aufnahme läuft',
    paused: 'Pausiert',
    starting: 'Startet…',
    saving: 'Wird vorbereitet…',
    limit: 'Bis zu 5 Minuten',
    left: { one: 'Noch {n} Sekunde', other: 'Noch {n} Sekunden' },
    interrupted:
      'Pausiert, weil du die App verlassen hast oder ein Anruf kam. Nichts ist verloren.',
    pause: 'Pause',
    resume: 'Fortsetzen',
    stop: 'Stopp',
    delete: 'Löschen',
  },
  ready: {
    body: 'Nur du kannst sie hören, bis du sie hinzufügst.',
    full: '5 Minuten sind erreicht, die Aufnahme wurde beendet.',
    again: 'Neu aufnehmen',
    add: 'Hinzufügen',
  },
  said: {
    started: 'Aufnahme läuft',
    paused: 'Aufnahme pausiert',
    resumed: 'Aufnahme geht weiter',
    stopped: 'Aufnahme beendet, {length}',
  },
  problems: {
    no_microphone: 'Es wurde kein Mikrofon gefunden.',
    not_started:
      'Das Mikrofon kann gerade nicht benutzt werden. Vielleicht benutzt es eine andere App.',
    not_saved: 'Die Aufnahme konnte nicht gespeichert werden.',
    too_short: 'Das war zu kurz.',
    tryAgain: 'Erneut versuchen',
  },
  discard: {
    title: 'Diese Aufnahme löschen?',
    body: 'Sie ist noch nicht hinzugefügt und geht verloren.',
    confirm: 'Löschen',
    cancel: 'Behalten',
  },
  play: {
    play: 'Abspielen',
    pause: 'Pause',
    loading: 'Wird geladen',
    position: 'Position',
    offline: 'Verbinde dich mit dem Internet, um diese Sprachnotiz abzuspielen.',
    not_there: 'Sie wurde noch nicht hochgeladen.',
    failed: 'Diese Sprachnotiz kann nicht abgespielt werden.',
    more: 'Mehr zu dieser Sprachnotiz',
  },
};
