import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** O6 Intro cards and P14 Language strings (ux-spec O6, P14; D16, D18). */
const en = {
  intro: {
    skip: 'Skip',
    next: 'Next',
    getStarted: 'Get started',
    skipLabel: 'Skip the intro',
    /** Read by screen readers when a card comes into view; also the page dots' label. */
    position: 'Card {n} of {total}',
    announce: '{title}. Card {n} of {total}',
    language: {
      title: 'Choose your language',
      body: 'You can change it any time in Settings → Language.',
    },
    cards: {
      myTasks: {
        title: 'My Tasks',
        body: 'Tasks assigned to you, from every project, in one list by due date. The tabs below take you to Projects, Search, Inbox and Settings.',
      },
      projects: {
        title: 'Projects and statuses',
        body: 'Each task in a project has a status. Projects open in List view; pick Board view, with one column per status, from the ⋯ menu.',
      },
      newTask: {
        title: 'New tasks save as you type',
        body: 'Tap + and give the task a title; it is saved once you pause. Add a project, assignee or due date if you like. There is no Save button.',
      },
      find: {
        title: 'Search, filter and sort',
        body: 'Lists have one bar: a search box, a filter and a sort. Your saved filters are at the top of the filter sheet.',
      },
      people: {
        title: 'Share with your people',
        body: 'Add people from your contacts to a project or assign them a task. Share a task on WhatsApp.',
      },
    },
  },
  language: {
    title: 'Language',
    row: 'Language',
    footer: 'Names you give statuses, tags and templates stay as you typed them.',
  },
  replayIntro: 'Replay intro',
} as const;

export type OnboardingStrings = typeof en;
export const OS = defineStrings('onboarding', en, { hi, fr, de });
