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
  sectionHeader: '{title} · {n}',
  sectionLabel: '{title}, {n} tasks',
  sectionLabelOne: '{title}, 1 task',
  completedToday: 'Completed today ({n})',
  waiting: 'Waiting on others · {n}',
  waitingLabel: 'Waiting on others, {n} tasks',
  completed: 'Completed ({n})',
  firstRunTitle: 'Add your first task',
  firstRunBody: 'Tasks you create or that are assigned to you show up here.',
  firstRunButton: 'Add your first task',
  allDoneTitle: 'All done',
  allDoneBody: 'Nothing left on your plate. Enjoy it.',
  noneCreated: "You haven't created any open tasks.",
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
    group: 'Group',
    byDue: 'By due date',
    byProject: 'By project',
    sort: 'Sort',
    due: 'Due date',
    priority: 'Priority',
    showCompleted: 'Show completed',
    hideCompleted: 'Hide completed',
  },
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
