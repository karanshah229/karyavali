import type { Translation } from '@/i18n/catalog';

import type { DeleteAccountStrings } from './delete-strings';

export const fr: Translation<DeleteAccountStrings> = {
  row: 'Supprimer le compte',
  title: 'Supprimer le compte',
  offline: 'Connectez-vous à Internet pour supprimer votre compte.',
  warningTitle: 'Action irréversible',
  warningBody:
    'Votre profil, votre numéro et vos listes privées sont supprimés, ainsi que les projets ci-dessous. Vous serez déconnecté.',
  checking: 'Vérification de vos projets…',
  checkFailed: 'Impossible de vérifier vos projets.',
  tryAgain: 'Réessayer',
  deleted: 'Supprimés, avec leurs tâches',
  deletedFooter: 'Votre projet Personal et les projets que personne d’autre n’a rejoints.',
  newOwner: 'Nouveau propriétaire',
  newOwnerFooter: 'Cette personne devient propriétaire du projet, puis vous le quittez.',
  leave: 'Vous quittez',
  leaveFooter: 'Ces projets et leurs tâches restent à leurs membres.',
  stays: 'Ce qui reste',
  staysBody:
    'Les tâches, commentaires et temps que vous avez ajoutés dans des projets partagés restent. Les autres les voient sous « Quelqu’un ».',
  unassignedOne: 'Vous êtes retiré d’une tâche.',
  unassigned: 'Vous êtes retiré de {n} tâches.',
  export: 'Exportez d’abord vos données',
  continue: 'Continuer',
  confirmTitle: 'Supprimer votre compte ?',
  confirmBody: 'Votre compte et les données ci-dessus sont supprimés définitivement.',
  typePrompt: 'Saisissez {word} pour confirmer.',
  word: 'SUPPRIMER',
  inputLabel: 'Saisissez {word} pour confirmer',
  cancel: 'Annuler',
  confirm: 'Supprimer le compte',
  deleting: 'Suppression…',
  failed: 'Votre compte n’a pas pu être supprimé. Réessayez.',
  partial: 'Une partie de vos données n’a pas encore pu être supprimée. Réessayez.',
  done: 'Votre compte a été supprimé.',
};
