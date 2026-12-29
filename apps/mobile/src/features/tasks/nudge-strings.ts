import { defineStrings } from '@/i18n/catalog';

import { de } from './nudge-strings.de';
import { fr } from './nudge-strings.fr';
import { hi } from './nudge-strings.hi';

/**
 * KD-39 Nudge strings (ux-spec 12.4.12): the T3 ⋯ item, its result and the WhatsApp offer for
 * assignees not on Karyavali yet. Inbox and push sentences are in the inbox strings and on the
 * server (functions/src/notify/text.ts). `{names}` is a joined name list ("Amit and Priya").
 */
const en = {
  menu: 'Nudge',
  /** Second line of the ⋯ item. */
  menuFor: 'Remind {names} to finish it',
  /** …when the task waits for their approval. */
  menuApprove: 'Remind {names} to approve it',
  /** Second line when every assignee left to nudge is not on Karyavali yet. */
  menuWhatsApp: 'On WhatsApp: {names} not on Karyavali yet',
  /** The item is dimmed after a nudge, until the next day. */
  wait: 'Nudged today. You can nudge again tomorrow.',
  sent: 'Nudged {names}',
  offer: {
    title: 'Nudged {names}',
    body: 'Not on Karyavali yet: {names}. Send them a reminder on WhatsApp?',
    confirm: 'Send on WhatsApp',
    cancel: 'Not now',
  },
  offline: 'Connect to the internet to nudge.',
  already: 'You already nudged today. You can nudge again tomorrow.',
  failed: "Couldn't nudge. Try again.",
} as const;

export type NudgeStrings = typeof en;
export const NUS = defineStrings('nudge', en, { hi, fr, de });
