import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** O6 First-time setup and P14 Language strings (ux-spec O6, P14; D16, KD-1). */
const en = {
  setup: {
    next: 'Next',
    language: {
      title: 'Choose your language',
      body: 'You can change it any time in Settings → Language.',
    },
    /** States what contacts-service.ts and phone-names.ts do once contacts are allowed. */
    contacts: {
      title: 'Find people in your contacts',
      body: 'Assign tasks to people you know, and see them by the names you use.',
      points: [
        "Your contacts' numbers are sent to our server to check who is on Karyavali. Numbers that match no one are not stored.",
        'For those that match, the name and number are saved to your account so the web app can show them. Only you can see them. You can turn this off in Settings → People.',
      ],
    },
    notifications: {
      title: "Know when you're needed",
      body: 'Get a notification when someone assigns you a task, mentions you or comments, when a task changes status, and when one is due.',
      points: [
        'Choose which ones you get in Settings → Notifications.',
        'Everything still shows up in your Inbox.',
      ],
    },
  },
  language: {
    title: 'Language',
    row: 'Language',
    footer: 'Names you give statuses, tags and templates stay as you typed them.',
  },
} as const;

export type OnboardingStrings = typeof en;
export const OS = defineStrings('onboarding', en, { hi, fr, de });
