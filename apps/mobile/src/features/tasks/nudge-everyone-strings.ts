import { defineStrings } from '@/i18n/catalog';

import { de } from './nudge-everyone-strings.de';
import { fr } from './nudge-everyone-strings.fr';
import { hi } from './nudge-everyone-strings.hi';

/**
 * KD-49 "Nudge everyone" strings (ux-spec 12.4.13): the J3 ⋯ item, its confirm, the result and
 * the WhatsApp list for people not on Karyavali yet. Inbox and push sentences are in the inbox
 * strings and on the server (functions/src/notify/text.ts). Counts use `plural`: `{n}` is the
 * number; the confirm title is built from `people` and `tasks`.
 */
const en = {
  menu: 'Nudge everyone',
  /** Second line of the ⋯ item. */
  menuFor: {
    one: 'Remind {n} person about their open tasks',
    other: 'Remind {n} people about their open tasks',
  },
  /** Second line when everyone left to nudge is not on Karyavali yet. */
  menuWhatsApp: {
    one: 'On WhatsApp: {n} person not on Karyavali yet',
    other: 'On WhatsApp: {n} people not on Karyavali yet',
  },
  /** Dimmed: nothing qualifies. */
  nothing: 'No open tasks with someone to nudge',
  /** Dimmed: used today. */
  wait: 'Nudged everyone today. You can nudge again tomorrow.',
  confirm: {
    title: 'Nudge {people} about {tasks}?',
    people: { one: '{n} person', other: '{n} people' },
    tasks: { one: '{n} open task', other: '{n} open tasks' },
    body: 'Each person gets one reminder in their Inbox for all their tasks.',
    notOnApp: {
      one: '{n} person not on Karyavali yet can get it on WhatsApp after.',
      other: '{n} people not on Karyavali yet can get it on WhatsApp after.',
    },
    nudge: 'Nudge',
    cancel: 'Cancel',
  },
  sent: { one: 'Nudged {n} person', other: 'Nudged {n} people' },
  offer: {
    body: 'Not on Karyavali yet: {names}. Send them a reminder on WhatsApp?',
    confirm: 'Send on WhatsApp',
    cancel: 'Not now',
  },
  whatsApp: {
    title: 'Remind on WhatsApp',
    tasks: { one: '{n} open task', other: '{n} open tasks' },
    noPhone: 'No phone number',
    opened: 'Sent',
    done: 'Done',
    /** The message for one person. `{list}` is one "• {title}" line per task. */
    message: 'Hi {name}, a reminder about your open tasks in *{project}*:\n{list}\n\n{link}',
    /** The same for tasks of several projects. */
    messageMixed: 'Hi {name}, a reminder about your open tasks:\n{list}\n\n{link}',
    more: '…and {n} more',
  },
  offline: 'Connect to the internet to nudge.',
  already: 'You already nudged everyone today. You can nudge again tomorrow.',
  failed: "Couldn't nudge. Try again.",
} as const;

export type NudgeEveryoneStrings = typeof en;
export const NES = defineStrings('nudge-everyone', en, { hi, fr, de });
