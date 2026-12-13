import type { Translation } from './catalog';
import type { Strings } from './en';

/** French. Missing keys fall back to English; see .ai/engineering/i18n.md. */
export const fr: Translation<Strings> = {
  common: {
    cancel: 'Annuler',
    done: 'Terminé',
    save: 'Enregistrer',
    add: 'Ajouter',
    tryAgain: 'Réessayer',
    stillLoading: 'Chargement…',
    notOnKaryavali: 'Pas encore sur Karyavali',
    you: 'Vous',
  },
  session: {
    settingUp: 'Création de votre compte…',
    failedTitle: 'Connexion inachevée',
    failedBody: 'Vérifiez votre connexion et réessayez.',
    retry: 'Réessayer',
    signOut: 'Se déconnecter',
  },
  shell: {
    offline: 'Hors ligne · Modifications gardées sur ce téléphone',
    offlineLabel: 'Hors ligne. Les modifications sont gardées sur ce téléphone.',
    tabs: {
      myTasks: 'Mes tâches',
      projects: 'Projets',
      search: 'Recherche',
      inbox: 'Réception',
      settings: 'Réglages',
    },
    inboxUnreadLabel: 'Réception, {n} non lus',
  },
  myTasks: { emptyTitle: 'Rien pour le moment', emptyBody: 'Vos tâches apparaîtront ici.' },
  projects: {
    emptyTitle: 'Aucun projet',
    emptyBody: 'Vos projets apparaîtront ici.',
    updated: 'Mis à jour {time}',
    loading: 'Chargement des projets',
  },
  search: {
    emptyTitle: 'Rechercher vos tâches',
    emptyBody: 'Trouvez des tâches et des projets sur ce téléphone.',
  },
  profile: {
    title: 'Réglages',
    general: 'Général',
    people: 'Personnes',
    contactsOn: 'Contacts : activés',
    contactsOff: 'Contacts : désactivés',
    contactsLimited: 'Contacts : limités',
    appearance: 'Apparence',
    about: 'À propos de Karyavali',
    signOut: 'Se déconnecter',
    signOutTitle: 'Se déconnecter ?',
    signOutBody:
      'Vos tâches seront retirées de ce téléphone. Elles restent en sécurité dans votre compte.',
    signOutOffline: 'Connectez-vous à Internet pour vous déconnecter.',
    signOutPending:
      'Vous avez {n} modifications non synchronisées. Connectez-vous à Internet, puis déconnectez-vous.',
    signOutPendingOne:
      'Vous avez {n} modification non synchronisée. Connectez-vous à Internet, puis déconnectez-vous.',
    editProfileLabel: 'Modifier le profil, {name}',
    photoFailedBadge: 'Photo non envoyée',
  },
  editProfile: {
    title: 'Modifier le profil',
    phone: 'Numéro de téléphone',
    phoneFootnote: 'Pour changer de numéro, déconnectez-vous et reconnectez-vous avec le nouveau.',
    photoFailed: "La photo n'a pas été envoyée. Réessayez.",
    saveFailed: "Impossible d'enregistrer votre profil. Réessayez.",
  },
  appearance: { title: 'Apparence', system: 'Système', light: 'Clair', dark: 'Sombre' },
  about: {
    title: 'À propos',
    version: 'Version {version} ({build})',
    sourceCode: 'Code source',
    privacy: 'Confidentialité',
    terms: 'Conditions',
    footer: 'Fait avec soin. Licence MIT.',
  },
};
