import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/** Selecting tasks and bulk actions (KD-48; ux-spec 9.9a). Use `fmt()` / `plural()` from '@/i18n'. */
const en = {
  select: 'Select',
  selectHint: 'Select tasks to change them together',
  stop: 'Stop selecting',
  selected: '{n} selected',
  selectAll: 'Select all',
  selectAllN: 'Select all {n}',
  selectAllIn: 'Select all in {group}',
  selectAllShown: 'Select all {n} shown',
  filtered: 'Filtered',
  filteredN: 'Filtered · {n}',
  filteredOf: 'Filtered · {n} of {m} tasks shown',
  more: 'More',
  moreLabel: 'More actions',
  complete: 'Complete',
  reopen: 'Reopen',
  changeStatus: 'Change Status',
  oneProject: 'To change the Status, select tasks from one project only.',
  rowHint: 'Double-tap to select or unselect.',
  ask: {
    status: 'Change {n} of {m} tasks?',
    complete: 'Complete {n} of {m} tasks?',
    reopen: 'Reopen {n} of {m} tasks?',
    statusAll: 'Change {n} tasks?',
    completeAll: 'Complete {n} tasks?',
    statusAllOne: 'Change 1 task?',
    completeAllOne: 'Complete 1 task?',
    statusConfirm: 'Change',
    cancel: 'Cancel',
  },
  same: '{n} need no change.',
  sameOne: '1 needs no change.',
  skip: {
    view_only: '{n} are skipped: you can only view them.',
    view_onlyOne: '1 is skipped: you can only view it.',
    archived: '{n} are skipped: they are archived.',
    archivedOne: '1 is skipped: it is archived.',
    linked_task: '{n} are skipped: they are Linked tasks and follow their originals.',
    linked_taskOne: '1 is skipped: it is a Linked task and follows its original.',
    project_archived: '{n} are skipped: their project is archived.',
    project_archivedOne: '1 is skipped: its project is archived.',
    not_your_part: '{n} are skipped: other people have to complete them.',
    not_your_partOne: '1 is skipped: other people have to complete it.',
  },
  blocked: '{n} are Blocked by tasks that are not done.',
  blockedOne: '1 is Blocked by a task that is not done.',
  forEveryone: 'In {n}, others have not done their part yet. This completes them for everyone.',
  forEveryoneOne: 'In 1, others have not done their part yet. This completes it for everyone.',
  result: {
    saving: 'Saving {done} of {n} tasks',
    changed: 'Changed {n} tasks',
    changedOne: 'Changed 1 task',
    skipped: '{n} skipped',
    failed: "{n} couldn't be changed.",
    failedOne: "1 couldn't be changed.",
    tryAgain: 'Try again',
  },
  list: {
    title: 'Tasks',
    empty: 'This list is no longer available',
    emptyBody: 'Open the project to see its tasks.',
  },
} as const;

export type BulkStrings = typeof en;
export const BKS = defineStrings('bulk', en, { hi, fr, de });
