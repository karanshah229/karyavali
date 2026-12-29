import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** P7 Notifications, priming and push channel strings (ux-spec 12.11, 12.16, F6, 16.2). */
const en = {
  title: 'Notifications',
  profileRow: 'Notifications',
  on: 'On',
  off: 'Off',
  card: {
    askTitle: 'Get notified',
    askBody: 'Hear about assignments, mentions and replies.',
    askButton: 'Turn on notifications',
    deniedTitle: 'Notifications are off',
    deniedBody: 'Turn them on in Settings to hear about assignments and mentions.',
    deniedButton: 'Open Settings',
  },
  pushSection: 'Push notifications',
  toggles: {
    assignments: {
      title: 'Assignments',
      subtitle: 'When someone assigns you a task or adds you to a project',
    },
    mentions: {
      title: 'Mentions and replies',
      subtitle: 'When someone @mentions you or replies to your comment',
    },
    comments: {
      title: 'Comments',
      subtitle: "New comments on tasks you're assigned to, created or commented on",
    },
    status: {
      title: 'Status changes',
      subtitle: "When tasks you're assigned to, created or commented on move to another status",
    },
    // KD-39: nudges come on this switch and channel too.
    reminders: {
      title: 'Due date reminders',
      subtitle: 'And when someone nudges you about a task',
    },
  },
  remindersSection: 'Reminders',
  remindMe: 'Remind me',
  leads: { at_time: 'At due time', '1h': '1 hour before', '1d': '1 day before' },
  remindersFootnote:
    'Tasks without a time are reminded at {time} on the due date (the day before with "1 day before").',
  moreSettings: 'More settings',
  /** M3 daily summary (12A.15). */
  digest: {
    section: 'Daily summary',
    title: 'Daily summary',
    subtitle: "Each morning: what's due, what's overdue and what changed yesterday",
    time: 'Time',
    timeLabel: 'Daily summary time, {time}',
    footnote: 'Skipped on days with nothing due, nothing to approve and no updates.',
    channel: 'Daily summary',
  },
  footer: 'Everything still shows up in your Inbox.',
  priming: {
    assignTitle: 'Get notified when {name} replies?',
    assignTitleNoName: 'Get notified when they reply?',
    inboxTitle: 'Get notified when someone assigns you a task?',
    body: 'Hear about assignments, mentions and replies.',
    turnOn: 'Turn on notifications',
    notNow: 'Not now',
  },
  /** Android channels = the P7 switches (12.16). */
  channels: {
    assignments: 'Assignments',
    mentions: 'Mentions and replies',
    comments: 'Comments',
    status: 'Status changes',
    reminders: 'Reminders',
  },
} as const;

export type NotificationStrings = typeof en;
export const NS = defineStrings('notifications', en, { hi, fr, de });
