import type { Translation } from '@/i18n/catalog';

import type { NudgeEveryoneStrings } from './nudge-everyone-strings';

/** French. Missing keys fall back to English. */
export const fr: Translation<NudgeEveryoneStrings> = {
  menu: 'Relancer tout le monde',
  menuFor: {
    one: 'Rappeler ses tâches ouvertes à {n} personne',
    other: 'Rappeler leurs tâches ouvertes à {n} personnes',
  },
  menuWhatsApp: {
    one: 'Sur WhatsApp : {n} personne pas encore sur Karyavali',
    other: 'Sur WhatsApp : {n} personnes pas encore sur Karyavali',
  },
  nothing: 'Aucune tâche ouverte à relancer',
  wait: "Tout le monde relancé aujourd'hui. Vous pourrez relancer demain.",
  confirm: {
    title: 'Relancer {people} pour {tasks} ?',
    people: { one: '{n} personne', other: '{n} personnes' },
    tasks: { one: '{n} tâche ouverte', other: '{n} tâches ouvertes' },
    body: 'Chaque personne reçoit un seul rappel dans sa boîte de réception pour toutes ses tâches.',
    notOnApp: {
      one: "{n} personne pas encore sur Karyavali pourra l'avoir sur WhatsApp ensuite.",
      other: "{n} personnes pas encore sur Karyavali pourront l'avoir sur WhatsApp ensuite.",
    },
    nudge: 'Relancer',
    cancel: 'Annuler',
  },
  sent: { one: '{n} personne relancée', other: '{n} personnes relancées' },
  offer: {
    body: 'Pas encore sur Karyavali : {names}. Leur envoyer un rappel sur WhatsApp ?',
    confirm: 'Envoyer sur WhatsApp',
    cancel: 'Plus tard',
  },
  whatsApp: {
    title: 'Rappeler sur WhatsApp',
    tasks: { one: '{n} tâche ouverte', other: '{n} tâches ouvertes' },
    noPhone: 'Pas de numéro',
    opened: 'Envoyé',
    done: 'Terminé',
    message:
      'Bonjour {name}, un rappel de vos tâches ouvertes dans *{project}* :\n{list}\n\n{link}',
    messageMixed: 'Bonjour {name}, un rappel de vos tâches ouvertes :\n{list}\n\n{link}',
    more: '…et {n} de plus',
  },
  offline: 'Connectez-vous à Internet pour relancer.',
  already: "Vous avez déjà relancé tout le monde aujourd'hui. Vous pourrez relancer demain.",
  failed: 'Impossible de relancer. Réessayez.',
};
