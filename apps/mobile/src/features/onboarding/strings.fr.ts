import type { Translation } from '@/i18n/catalog';

import type { OnboardingStrings } from './strings';

export const fr: Translation<OnboardingStrings> = {
  intro: {
    skip: 'Passer',
    next: 'Suivant',
    getStarted: 'Commencer',
    skipLabel: 'Passer l’intro',
    position: 'Carte {n} sur {total}',
    announce: '{title}. Carte {n} sur {total}',
    language: {
      title: 'Choisissez votre langue',
      body: 'Vous pouvez la changer à tout moment dans Réglages → Langue.',
    },
    cards: {
      myTasks: {
        title: 'Mes tâches',
        body: 'Les tâches qui vous sont assignées, de tous vos projets, dans une seule liste par échéance. Les onglets du bas mènent à Projets, Recherche, Réception et Réglages.',
      },
      projects: {
        title: 'Projets et statuts',
        body: 'Chaque tâche d’un projet a un statut. Les projets s’ouvrent en vue Liste ; choisissez la vue Tableau, avec une colonne par statut, dans le menu ⋯.',
      },
      newTask: {
        title: 'Les tâches s’enregistrent pendant la saisie',
        body: 'Touchez + et donnez un titre à la tâche ; elle est enregistrée dès que vous faites une pause. Ajoutez un projet, un responsable ou une échéance si vous voulez. Pas de bouton Enregistrer.',
      },
      find: {
        title: 'Chercher, filtrer et trier',
        body: 'Les listes ont une seule barre : un champ de recherche, un filtre et un tri. Vos filtres enregistrés sont en haut du volet des filtres.',
      },
      people: {
        title: 'Partagez avec vos proches',
        body: 'Ajoutez des personnes de vos contacts à un projet ou assignez-leur une tâche. Partagez une tâche sur WhatsApp.',
      },
    },
  },
  language: {
    title: 'Langue',
    row: 'Langue',
    footer:
      'Les noms que vous donnez aux statuts, tags et modèles restent tels que vous les avez saisis.',
  },
  replayIntro: 'Revoir l’intro',
};
