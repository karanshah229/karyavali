import { M3_HISTORY_SENTENCES, M4_HISTORY_SENTENCES } from '@karyavali/shared';

import { defineStrings } from '@/i18n/catalog';

import { de } from './strings.de';
import { fr } from './strings.fr';
import { hi } from './strings.hi';

/**
 * History strings (ux-spec §16.3 sentences, T3 activity, T8). Feature-local until merged into
 * src/i18n/en.ts. `{actor}` is bolded by the renderer, so sentences are split into a bold actor
 * and the rest.
 */
const en = {
  title: 'History',
  you: 'You',
  someone: 'Someone',
  automation: 'Automation',
  /** M4 (16.3). */
  deletedField: 'a deleted field',
  aField: 'a field',
  statusWord: 'the status',
  ruleDeleted: 'This rule was deleted.',
  watched: {
    priority: 'priority',
    dueAt: 'the due date',
    tagIds: 'tags',
    assigneeIds: 'assignees',
  },
  system: 'Karyavali',
  /**
   * Verb swaps when the person is the reader ("a=avez|est=êtes"), for languages where "You" takes
   * another verb form than a name. Empty in English. See domain/viewer-verbs.ts.
   */
  youVerbs: '',
  today: 'Today',
  yesterday: 'Yesterday',
  waitingToSync: 'Waiting to sync',
  showAll: 'Show all history ({n})',
  empty: 'No history yet.',
  emptyFiltered: 'Nothing here for this filter.',
  filterLabel: 'Filter history',
  filters: {
    all: 'All',
    status: 'Status changes',
    fields: 'Field changes',
    comments: 'Comments',
    people: 'People',
  },
  beforeAfter: { before: 'Before', after: 'After', empty: '(empty)' },
  pendingLabel: 'Waiting to sync: {text}',
  entryLabel: '{text}, {time}',
  deletedTag: 'a deleted tag',
  aBlocker: 'another task',
  youLower: 'you',
  deletedStatus: 'a deleted status',
  untitledSubtask: 'a subtask',
  noneValue: 'None',
  priorities: { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' },
  sentences: {
    created: 'created this task',
    renamed: 'renamed this from "{old}"',
    moved: 'moved this from {old} to {new}',
    movedTo: 'moved this to {new}',
    dueSet: 'set the due date to {new}',
    dueChanged: 'changed the due date from {old} to {new}',
    dueRemoved: 'removed the due date',
    startSet: 'set the start date to {new}',
    startChanged: 'changed the start date from {old} to {new}',
    startRemoved: 'removed the start date',
    priority: 'changed priority from {old} to {new}',
    tagAdded: 'added the tag {tag}',
    tagRemoved: 'removed the tag {tag}',
    notes: 'edited the notes',
    subtaskAdded: 'added the subtask {title}',
    subtaskRemoved: 'removed the subtask {title}',
    subtaskDeleted: 'deleted the subtask {title}',
    subtaskRestored: 'restored the subtask {title}',
    checklistAdded: 'added "{text}" to the checklist',
    checklistChecked: 'checked "{text}"',
    checklistUnchecked: 'unchecked "{text}"',
    checklistRemoved: 'removed "{text}" from the checklist',
    checklistRenamed: 'renamed "{old}" to "{new}" in the checklist',
    archived: 'archived this task',
    unarchived: 'unarchived this task',
    deleted: 'deleted this task',
    restored: 'restored this task',
    // M2 (ux-spec §16.3 "M2 History sentences"). {actor} is prepended in bold.
    assigned: 'assigned {name}',
    assignedYou: 'assigned {you}',
    assignedYourself: 'assigned yourself',
    unassigned: 'unassigned {name}',
    unassignedThemselves: 'unassigned themselves',
    unassignedRemoved: 'unassigned {name} (removed from the project)',
    addedToProject: 'added {name} to the project',
    addedToProjectPending: 'added {name} to the project (joins when they sign up)',
    joined: 'joined Karyavali',
    commented: 'commented',
    replied: 'replied to {name}',
    commentEdited: 'edited a comment',
    commentDeleted: 'deleted a comment',
    modeAll: 'changed completion to Everyone completes',
    modeAny: 'changed completion to Anyone completes',
    partDone: 'marked their part done ({n} of {m})',
    partUndone: 'marked their part not done ({n} of {m})',
    // KD-94
    finishedWaiting: 'finished this. Waiting for {name} to approve',
    approved: 'approved this',
    withoutPhoto: 'completed this without a photo',
    photoOn: 'turned on Needs a photo',
    photoOff: 'turned off Needs a photo',
    sentBack: 'sent this back',
    sentBackReason: 'sent this back: {reason}',
    approverPerson: 'set the approver to {name}',
    approverNone: 'set No approver',
    approverInherit: 'removed the approver set here',
    completed: 'completed this',
    completedForced: 'completed this for everyone ({n} of {m} had marked their part)',
    movedWhileBlocked: 'moved this to {new} while it was blocked by {id}',
    linkAdded: {
      blocked_by: 'marked this as blocked by {task}',
      blocks: 'marked this as blocking {task}',
      relates_to: 'marked this as related to {task}',
    },
    linkRemoved: {
      blocked_by: 'removed blocked by {task}',
      blocks: 'removed blocking {task}',
      relates_to: 'removed related to {task}',
    },
    linkHidden: "marked this as blocked by a task you can't see",
    shared: 'shared this on WhatsApp',
  },
  /** Shared M3/M4 sentences (Linked tasks, copies, time, repeat; fields, rules, imports). */
  m3: M3_HISTORY_SENTENCES,
  m4: M4_HISTORY_SENTENCES,
} as const;

export type HistoryStrings = typeof en;
export const historyStrings = defineStrings('history', en, { hi, fr, de });
