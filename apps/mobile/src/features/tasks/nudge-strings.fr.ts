import type { Translation } from '@/i18n/catalog';

import type { NudgeStrings } from './nudge-strings';

/** French. Missing keys fall back to English. */
export const fr: Translation<NudgeStrings> = {
  menu: 'Relancer',
  menuFor: 'Rappeler à {names} de la terminer',
  menuApprove: "Rappeler à {names} de l'approuver",
  menuWhatsApp: 'Sur WhatsApp : {names} pas encore sur Karyavali',
  wait: "Relancé aujourd'hui. Vous pourrez relancer demain.",
  sent: 'Relance envoyée à {names}',
  offer: {
    title: 'Relance envoyée à {names}',
    body: 'Pas encore sur Karyavali : {names}. Leur envoyer un rappel sur WhatsApp ?',
    confirm: 'Envoyer sur WhatsApp',
    cancel: 'Plus tard',
  },
  offline: 'Connectez-vous à Internet pour relancer.',
  already: "Vous avez déjà relancé aujourd'hui. Vous pourrez relancer demain.",
  failed: 'Impossible de relancer. Réessayez.',
};
