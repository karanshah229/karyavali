import type { Translation } from '@/i18n/catalog';

import type { NotificationStrings } from './strings';

/** French. Missing keys fall back to English. */
export const fr: Translation<NotificationStrings> = {
  title: 'Notifications',
  profileRow: 'Notifications',
  on: 'Activées',
  off: 'Désactivées',
  card: {
    askTitle: 'Recevoir des notifications',
    askBody: 'Soyez averti des attributions, mentions et réponses.',
    askButton: 'Activer les notifications',
    deniedTitle: 'Notifications désactivées',
    deniedBody: 'Activez-les dans Paramètres pour être averti des attributions et mentions.',
    deniedButton: 'Ouvrir Paramètres',
  },
  pushSection: 'Notifications push',
  toggles: {
    assignments: {
      title: 'Attributions',
      subtitle: 'Quand on vous attribue une tâche ou vous ajoute à un projet',
    },
    mentions: {
      title: 'Mentions et réponses',
      subtitle: 'Quand on vous @mentionne ou répond à votre commentaire',
    },
    comments: {
      title: 'Commentaires',
      subtitle:
        'Nouveaux commentaires sur les tâches qui vous sont attribuées, créées ou commentées par vous',
    },
    status: {
      title: 'Changements de statut',
      subtitle: 'Quand ces tâches passent à un autre statut',
    },
    reminders: {
      title: "Rappels d'échéance",
      subtitle: "Et quand quelqu'un vous relance pour une tâche",
    },
  },
  remindersSection: 'Rappels',
  remindMe: 'Me rappeler',
  leads: { at_time: "À l'heure d'échéance", '1h': '1 heure avant', '1d': '1 jour avant' },
  remindersFootnote:
    "Les tâches sans heure sont rappelées à {time} le jour de l'échéance (la veille avec « 1 jour avant »).",
  moreSettings: 'Plus de réglages',
  digest: {
    section: 'Résumé du jour',
    title: 'Résumé du jour',
    subtitle: 'Chaque matin : ce qui est à faire, en retard et ce qui a changé hier',
    time: 'Heure',
    timeLabel: 'Heure du résumé du jour, {time}',
    footnote: 'Pas envoyé les jours sans échéance, sans rien à approuver et sans nouveauté.',
    channel: 'Résumé du jour',
  },
  footer: 'Tout reste visible dans votre boîte de réception.',
  priming: {
    assignTitle: 'Être averti quand {name} répond ?',
    assignTitleNoName: 'Être averti de leur réponse ?',
    inboxTitle: 'Être averti quand on vous attribue une tâche ?',
    body: 'Soyez averti des attributions, mentions et réponses.',
    turnOn: 'Activer les notifications',
    notNow: 'Plus tard',
  },
  channels: {
    assignments: 'Attributions',
    mentions: 'Mentions et réponses',
    comments: 'Commentaires',
    status: 'Changements de statut',
    reminders: 'Rappels',
  },
};
