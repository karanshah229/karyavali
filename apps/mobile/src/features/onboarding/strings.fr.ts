import type { Translation } from '@/i18n/catalog';

import type { OnboardingStrings } from './strings';

export const fr: Translation<OnboardingStrings> = {
  setup: {
    next: 'Suivant',
    language: {
      title: 'Choisissez votre langue',
      body: 'Vous pouvez la changer à tout moment dans Réglages → Langue.',
    },
    contacts: {
      title: 'Retrouvez vos contacts',
      body: 'Attribuez des tâches aux personnes que vous connaissez et voyez-les sous les noms que vous utilisez.',
      points: [
        'Les numéros de vos contacts sont envoyés à notre serveur pour vérifier qui est sur Karyavali. Ceux qui ne correspondent à personne ne sont pas conservés.',
        'Pour ceux qui correspondent, le nom et le numéro sont enregistrés dans votre compte afin que l’application web puisse les afficher. Vous seul les voyez. Vous pouvez désactiver cela dans Réglages → Personnes.',
      ],
    },
    notifications: {
      title: 'Sachez quand on a besoin de vous',
      body: 'Recevez une notification quand on vous attribue une tâche, vous mentionne ou commente, quand une tâche change de statut et quand une échéance arrive.',
      points: [
        'Choisissez celles que vous recevez dans Réglages → Notifications.',
        'Tout reste visible dans votre boîte de réception.',
      ],
    },
  },
  language: {
    title: 'Langue',
    row: 'Langue',
    footer:
      'Les noms que vous donnez aux statuts, tags et modèles restent tels que vous les avez saisis.',
  },
};
