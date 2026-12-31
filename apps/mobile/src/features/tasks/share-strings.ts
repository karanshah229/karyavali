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
  shareSheet: 'Share',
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
  /** KD-98: the template has the subtasks. */
  subtasksMissing: "Some subtasks couldn't be loaded, so they are not in the message.",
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
  /** Several tasks in one message (KD-89). */
  list: {
    tasks: '{n} tasks',
    tasksOne: '1 task',
    messages: '{n} messages',
    messagesOne: '1 message',
    split: 'Too long for one WhatsApp message: sent as numbered messages.',
    shortened: 'Very long titles are shortened.',
    continued: 'A very long task goes on in the next message.',
    /** The choice before any template is picked (KD-98). */
    simple: 'Simple list',
    simpleHint: 'Title, due date and link',
    nameRepeats:
      'This template has the name and the task in one sentence, so the name comes with every task.',
    nobody:
      '{n} tasks have nobody else assigned. Only “Send without choosing a person” includes them.',
    nobodyOne:
      '1 task has nobody else assigned. Only “Send without choosing a person” includes it.',
    nextPart: 'Next: {name}, message {part} of {parts}',
    nextChat: 'Next: message {part} of {parts}',
    /** In the message; ":" or " (1/2):" follows. */
    forYou: '{n} tasks for you in Karyavali',
    forYouOne: '1 task for you in Karyavali',
    anyone: '{n} tasks in Karyavali',
    anyoneOne: '1 task in Karyavali',
    install: 'Get Karyavali and sign in with this number to see them: {appLink}',
  },
} as const;

export type ShareStrings = typeof en;
export const shareStrings = defineStrings('tasks-share', en, { hi, fr, de });
