import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** T1 My Tasks strings (ux-spec §16.2). Feature-local until merged into src/i18n/en.ts. */
const en = {
  title: 'My Tasks',
  sections: {
    pinned: 'Pinned',
    overdue: 'Overdue',
    today: 'Today',
    upcoming: 'Upcoming',
    noDate: 'No due date',
  },
  sectionLabel: '{title}, {n} tasks',
  sectionLabelOne: '{title}, 1 task',
  completedToday: 'Completed today',
  waiting: 'Waiting on others',
  firstRunTitle: 'Add your first task',
  firstRunBody: 'Tasks assigned to you and your own personal tasks show up here.',
  firstRunButton: 'Add your first task',
  allDoneTitle: 'All done',
  allDoneBody: 'Nothing left on your plate. Enjoy it.',
  noneCreated: "You haven't created any open tasks.",
  noneFromOthers: 'No open tasks that someone else created.',
  noneToApprove: 'Nothing is waiting for your approval.',
  /** F-4b/F-4c search · filter · sort bar and F-4a collapsible sections. */
  searchPlaceholder: 'Search my tasks',
  searchLabel: 'Search in My Tasks',
  noMatchTitle: 'No matching tasks',
  noMatchBody: 'Try a different word or clear the search.',
  completedTitle: 'Completed',
  sectionExpandHint: 'Shows the tasks',
  sectionCollapseHint: 'Hides the tasks',
  options: {
    show: 'Show',
    mine: 'Mine',
    created: 'Created by me',
    notCreated: 'Not created by me',
    toApprove: 'Waiting for my approval',
    byDue: 'By due date',
    byProject: 'By project',
    due: 'Due date',
    priority: 'Priority',
    hideCompleted: 'Hide completed',
  },
  /** KD-68: a column whose project this device doesn't know (yet). */
  board: { unknownProject: 'Unknown project' },
  row: {
    overdue: 'overdue',
    due: 'Due {date}',
    priority: '{p} priority',
    tags: 'Tags {list}',
    pinned: 'Pinned',
    subtasks: '{n} of {m} checklist items done',
    hint: 'Double-tap to open.',
    actions: { complete: 'Complete', reopen: 'Reopen', open: 'Open' },
  },
  completedAnnouncement: 'Completed',
  reopenedAnnouncement: 'Reopened',
} as const;

export type MyTasksStrings = typeof en;
export const myTasksStrings = defineStrings('my-tasks', en, { hi, fr, de });
