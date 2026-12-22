import { defineStrings } from '@/i18n/catalog';

import { de } from './delete-strings.de';
import { fr } from './delete-strings.fr';
import { hi } from './delete-strings.hi';

/** P17 Delete account and its confirmation (KD-36, ux-spec P17). */
const en = {
  row: 'Delete account',
  title: 'Delete account',
  /** The Settings row when offline (same pattern as Sign out). */
  offline: 'Connect to the internet to delete your account.',
  warningTitle: "This can't be undone",
  warningBody:
    'Your profile, your number and your private lists are deleted, along with the projects below. You will be signed out.',
  checking: 'Checking your projects…',
  checkFailed: "Couldn't check your projects.",
  tryAgain: 'Try again',
  deleted: 'Deleted, with their tasks',
  deletedFooter: 'Your Personal project and projects no one else has joined.',
  newOwner: 'New Owner',
  newOwnerFooter: 'They become the Owner of the project, then you leave it.',
  leave: 'You leave',
  leaveFooter: 'These projects and their tasks stay with their members.',
  stays: 'What stays',
  staysBody:
    'Tasks, comments and time you added in shared projects stay. Others see them under "Someone".',
  unassignedOne: 'You are taken off 1 task.',
  unassigned: 'You are taken off {n} tasks.',
  export: 'Export your data first',
  continue: 'Continue',
  confirmTitle: 'Delete your account?',
  confirmBody: 'Your account and the data above are deleted for good.',
  /** {word} is `word` below. */
  typePrompt: 'Type {word} to confirm.',
  /** The word to type. Keep it short, in capitals where the script has them. */
  word: 'DELETE',
  inputLabel: 'Type {word} to confirm',
  cancel: 'Cancel',
  confirm: 'Delete account',
  deleting: 'Deleting…',
  failed: "Your account couldn't be deleted. Try again.",
  partial: "Some of your data couldn't be deleted yet. Try again.",
  done: 'Your account was deleted.',
} as const;

export type DeleteAccountStrings = typeof en;
export const DAS = defineStrings('deleteAccount', en, { hi, fr, de });
