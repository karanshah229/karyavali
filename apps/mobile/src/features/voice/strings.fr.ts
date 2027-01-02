import type { Translation } from '@/i18n/catalog';

import type { VoiceStrings } from './strings';

/** French (formal "vous"). Missing keys fall back to English. */
export const fr: Translation<VoiceStrings> = {
  record: 'Enregistrer une note vocale',
  title: 'Note vocale',
  from: 'Note vocale de {name}',
  mine: 'Votre note vocale',
  withLength: 'Note vocale, {length}',
  chip: 'Note vocale · {length}',
  fileName: 'Note vocale {date} {time}',
  time: {
    minutes: { one: '{n} minute', other: '{n} minutes' },
    seconds: { one: '{n} seconde', other: '{n} secondes' },
    of: '{at} sur {length}',
  },
  ask: {
    body: 'Karyavali utilise le micro uniquement pendant que vous enregistrez une note vocale.',
    go: 'Continuer',
  },
  refused: {
    title: 'Le micro est désactivé',
    body: 'Activez le micro pour Karyavali dans les réglages pour enregistrer une note vocale.',
    openSettings: 'Ouvrir les réglages',
  },
  recording: {
    title: 'Enregistrement',
    paused: 'En pause',
    starting: 'Démarrage…',
    saving: 'Préparation…',
    limit: "Jusqu'à 5 minutes",
    left: { one: 'Encore {n} seconde', other: 'Encore {n} secondes' },
    interrupted: "En pause : vous avez quitté l'application ou reçu un appel. Rien n'est perdu.",
    pause: 'Pause',
    resume: 'Reprendre',
    stop: 'Arrêter',
    delete: 'Supprimer',
  },
  ready: {
    body: "Personne d'autre ne peut l'entendre avant que vous l'ajoutiez.",
    full: "Les 5 minutes sont atteintes, l'enregistrement s'est arrêté.",
    again: 'Réenregistrer',
    add: 'Ajouter',
  },
  said: {
    started: 'Enregistrement en cours',
    paused: 'Enregistrement en pause',
    resumed: "L'enregistrement reprend",
    stopped: 'Enregistrement arrêté, {length}',
  },
  problems: {
    no_microphone: 'Aucun micro trouvé.',
    not_started:
      "Le micro n'est pas disponible pour le moment. Une autre application l'utilise peut-être.",
    not_saved: "L'enregistrement n'a pas pu être sauvegardé.",
    too_short: "C'était trop court.",
    tryAgain: 'Réessayer',
  },
  discard: {
    title: 'Supprimer cet enregistrement ?',
    body: "Il n'est pas encore ajouté et sera perdu.",
    confirm: 'Supprimer',
    cancel: 'Garder',
  },
  play: {
    play: 'Lire',
    pause: 'Pause',
    loading: 'Chargement',
    position: 'Position',
    offline: 'Connectez-vous à Internet pour écouter cette note vocale.',
    not_there: "Elle n'est pas encore envoyée.",
    failed: 'Cette note vocale ne peut pas être lue.',
    more: 'Plus sur cette note vocale',
  },
};
