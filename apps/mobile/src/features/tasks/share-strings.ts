import { defineStrings } from '@/i18n/catalog';

import { de } from './share-strings.de';
import { fr } from './share-strings.fr';
import { hi } from './share-strings.hi';

/**
 * T11 Share on WhatsApp strings (ux-spec 12.6, §16.2 "T11 (M2)", features/whatsapp-share.md).
 * Feature-local like `strings.ts`. Placeholders use `{name}`; fill them with `fmt` from '@/i18n'.
 */
const en = {
  button: 'Share',
  title: 'Share on WhatsApp',
  cancel: 'Cancel',
  sendTo: 'Send to',
  withoutPerson: 'Send without choosing a person',
  copy: 'Copy message',
  copied: 'Copied',
  sendMany: 'Send to {n} people',
  sendOne: 'Send to {name}',
  chooseSomeone: 'Choose someone',
  chooseChat: 'Choose a chat on WhatsApp',
  shareSheet: 'Share…',
  showFull: 'Show full message',
  noPhone: 'No phone number',
  dormant: 'Not on Karyavali yet · Gets the install link',
  next: 'Next: {name}',
  openWhatsApp: 'Open WhatsApp',
  skip: 'Skip',
  progress: '{n} of {m} sent',
  sharedWith: 'Shared with {names}',
  done: 'Done',
  and: '{a} and {b}',
  listMore: '{list} and {last}',
  rowLabel: '{name}, {state}',
  selected: 'selected',
  notSelected: 'not selected',
  message: {
    greeting: 'Hi {name},',
    project: 'Project: {name}',
    due: 'Due: {date}',
    priority: 'Priority: {level}',
    status: 'Status: {name}',
    alsoAssigned: 'Also assigned: {names}',
    blockedBy: 'Blocked by: {names}',
    openInApp: 'Open in Karyavali: {appLink}',
    install: 'Get Karyavali and sign in with this number to see it: {appLink}',
  },
} as const;

export type ShareStrings = typeof en;
export const shareStrings = defineStrings('tasks-share', en, { hi, fr, de });
