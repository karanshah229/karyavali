import { defineStrings } from '@/i18n/catalog';

import { de } from './approval-strings.de';
import { fr } from './approval-strings.fr';
import { hi } from './approval-strings.hi';

/**
 * KD-94 Approver strings: the project setting, the task's row and menu, waiting, Approve and
 * Send back. Inbox and push sentences are in the inbox strings and on the server.
 */
const en = {
  row: 'Approver',
  rowLabel: 'Approver: {value}',
  none: 'No approver',
  you: 'You',
  fromProject: '{name} · from the project',
  same: 'Same as the project',
  sameDetail: 'Now: {name}',
  people: 'People',
  cant: "{name} can't approve here. {owner} does.",
  cantYou: "{name} can't approve here. You do.",
  cantDetail: "Can't approve yet. The Owner does until they join.",
  help: 'Only this person can mark the task done. Everyone else asks by finishing it.',
  projectHelp:
    'Only this person can mark tasks in this project done. It counts at once for all open tasks. A task can have its own approver.',
  sameAccount: 'Same as my account',
  fromAccount: 'From your account',
  accountHelp:
    'Only this person can mark tasks done, in every project you own. It counts at once for all open tasks. A project or a task can have its own approver.',
  accountNote:
    'Only the approver can mark tasks done in the projects you own. A project or a task can have its own.',
  accountPeople: 'People in your projects',
  notIn: "{name} isn't in {projects}. You approve there until you add them.",
  cantIn: "{name} can't approve in {projects} yet. You do.",
  more: '{n} more',
  waiting: 'Waiting for approval',
  asked: '{name} has been asked to approve.',
  askYou: '{names} finished this. Is it done?',
  askYouPlain: 'This is finished. Is it done?',
  approve: 'Approve',
  sendBack: 'Send back',
  sentBack: '{name} sent this back',
  sentBackYou: 'You sent this back',
  waits: 'Waiting for {name} to approve.',
  only: 'Only {name} can mark this done.',
  sheet: {
    title: 'What still needs doing?',
    placeholder: 'Optional',
    note: 'The task opens again, and everyone who had finished it is told.',
    confirm: 'Send back',
  },
  remove: {
    title: 'Remove the approver?',
    task: 'This task is waiting for approval. It will be marked done.',
    one: '1 task is waiting for approval. It will be marked done.',
    other: '{n} tasks are waiting for approval. They will be marked done.',
    any: 'Tasks that are waiting for approval will be marked done.',
    confirm: 'Remove',
    cancel: 'Cancel',
  },
} as const;

export type ApprovalStrings = typeof en;
export const APS = defineStrings('approval', en, { hi, fr, de });
