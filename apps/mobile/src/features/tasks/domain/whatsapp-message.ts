/**
 * T11 Share on WhatsApp: the message, wa.me links and the per-person sequence (ux-spec 12.6, F5,
 * features/whatsapp-share.md). Pure, unit-tested (whatsapp-message.test.ts).
 */
import {
  builtinShareTemplate,
  DEFAULT_SHARE_TEMPLATE_ID,
  renderShareTemplate,
  type ShareTemplateValues,
} from '@karyavali/shared';

import { LINKS } from '@/constants/links';
import { SUBTASKS_SHOWN, subtasksText } from '@/features/share-templates/domain/templates';
import { fmt, getLocale } from '@/i18n';
import { WEB_ORIGIN } from '@/lib/env';

import { shareStrings as SS } from '../share-strings';

/** The app's URL scheme (app.config.ts `scheme`). */
/**
 * Link to a task: WhatsApp makes it tappable, it opens the app on phones that have it
 * (assetlinks.json) and the web app everywhere else.
 */
export function taskDeepLink(projectId: string, taskId: string): string {
  return `${WEB_ORIGIN}/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`;
}

/** Everything the message shows, already formatted by the caller (sender's names and locale). */
export type ShareTaskInfo = {
  title: string;
  shortId: string | null;
  projectName: string | null;
  /** "Fri 5 Dec", "Today"… or null. */
  dueText: string | null;
  /** "High" or null (no priority). */
  priorityLabel: string | null;
  statusName: string | null;
  description: string | null;
  /** Open blockers' titles (visible ones). */
  blockedBy: readonly string[];
  /** "2 of 5 done", or null without a checklist (template variable {checklist}). */
  checklistText?: string | null;
  /** Titles of the open subtasks, in their order (template variable {subtasks}, KD-98). */
  subtasks?: readonly string[];
  /** At most this many of them are named; the rest is "and 3 more". */
  subtasksShown?: number;
};

export type ShareRecipient = {
  personId: string;
  /** Sender's (L2) name for the person. */
  name: string;
  /** A number the sender has for them, E.164; null = can't be messaged directly. */
  phoneE164: string | null;
  /** Not on Karyavali yet: gets the install line instead of the deep link. */
  dormant: boolean;
};

export const DESCRIPTION_EXCERPT = 120;

/** First 120 characters at a word boundary, "…" when cut. Markdown marks removed. */
export function descriptionExcerpt(text: string | null | undefined, limit = DESCRIPTION_EXCERPT) {
  const flat = (text ?? '')
    .replace(/[*_#>`~]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!flat) return null;
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  return `${(space > limit / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`;
}

/** "Amit", "Amit and Karan", "Amit, Karan and Priya". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return fmt(SS.and, { a: names[0] ?? '', b: names[1] ?? '' });
  return fmt(SS.listMore, {
    list: names.slice(0, -1).join(', '),
    last: names[names.length - 1] ?? '',
  });
}

/**
 * The Detailed built-in in the app language (D16): the whatsapp-share.md format, used when no
 * template is chosen.
 */
export function defaultShareBody(): string {
  return builtinShareTemplate(DEFAULT_SHARE_TEMPLATE_ID, getLocale())?.body ?? '';
}

type MessageOpts = {
  greetingName: string | null;
  alsoAssigned: readonly string[];
  lastLine: string;
};

/** Template variables for one message (F-4d ix, shared `SHARE_TEMPLATE_VARIABLES`). */
export function shareValues(task: ShareTaskInfo, opts: MessageOpts): ShareTemplateValues {
  return {
    name: opts.greetingName,
    title: task.title,
    id: task.shortId,
    status: task.statusName,
    project: task.projectName,
    due: task.dueText,
    priority: task.priorityLabel,
    assignees: opts.alsoAssigned.join(', '),
    checklist: task.checklistText ?? null,
    subtasks: subtasksText(task.subtasks, task.subtasksShown),
    blockedBy: task.blockedBy.join(', '),
    notes: descriptionExcerpt(task.description),
    link: opts.lastLine,
  };
}

/**
 * The message from a template body (default: Detailed). `greetingName` null = generic message
 * (no greeting). `alsoAssigned` = the other assignees' names for this recipient. A line whose
 * fields are all empty is left out (shared `renderShareTemplate`).
 */
export function buildShareMessage(
  task: ShareTaskInfo,
  opts: MessageOpts & { body?: string },
): string {
  return renderShareTemplate(opts.body ?? defaultShareBody(), shareValues(task, opts));
}

/** Last line per recipient: deep link for people on Karyavali, install line for dormant people. */
export function lastLineFor(
  recipient: Pick<ShareRecipient, 'dormant'> | null,
  deepLink: string,
  appLink: string = LINKS.appLink,
): string {
  return recipient?.dormant
    ? fmt(SS.message.install, { appLink })
    : fmt(SS.message.openInApp, { appLink: deepLink });
}

/** Message for one recipient (greeting with their name, the others as "Also assigned"). */
export function messageFor(
  task: ShareTaskInfo,
  recipient: ShareRecipient,
  allAssignees: readonly { personId: string; name: string }[],
  deepLink: string,
  body?: string,
): string {
  return buildShareMessage(task, {
    body,
    greetingName: recipient.name,
    alsoAssigned: allAssignees.filter((a) => a.personId !== recipient.personId).map((a) => a.name),
    lastLine: lastLineFor(recipient, deepLink),
  });
}

/** Generic message: no greeting, every assignee listed, the deep link. */
export function genericMessage(
  task: ShareTaskInfo,
  allAssignees: readonly { name: string }[],
  deepLink: string,
  body?: string,
): string {
  return buildShareMessage(task, {
    body,
    greetingName: null,
    alsoAssigned: allAssignees.map((a) => a.name),
    lastLine: lastLineFor(null, deepLink),
  });
}

/** `https://wa.me/<digits>?text=…`, or the chat picker `https://wa.me/?text=…` without a number. */
export function whatsAppUrl(text: string, phoneE164?: string | null): string {
  const digits = (phoneE164 ?? '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * Names fewer subtasks when the longest link of a message would be too long, but always one: the
 * rest is counted ("and 3 more").
 */
export function withSubtasksThatFit(
  task: ShareTaskInfo,
  longestLink: (task: ShareTaskInfo) => number,
  max: number,
): ShareTaskInfo {
  let fitted = task;
  let shown = Math.min(task.subtasks?.length ?? 0, SUBTASKS_SHOWN);
  while (shown > 1 && longestLink(fitted) > max) {
    shown--;
    fitted = { ...task, subtasksShown: shown };
  }
  return fitted;
}

// ---------- sequence: one WhatsApp chat per person, "Next: {name}" in between ----------

export type ShareSequence = {
  queue: readonly string[];
  /** Index of the person being handled now (queue.length = finished). */
  index: number;
  /** People WhatsApp was opened for (History records only these). */
  opened: readonly string[];
  /** away = WhatsApp is open for queue[index]; next = back in the app, waiting for the user. */
  phase: 'away' | 'next' | 'done';
};

export type ShareSequenceAction =
  | { type: 'opened' }
  | { type: 'returned' }
  | { type: 'skip' }
  /** WhatsApp could not be opened for the current person: offer Open again / Skip. */
  | { type: 'failed' };

/** Starts with WhatsApp opening for the first person. */
export function startSequence(queue: readonly string[]): ShareSequence {
  return { queue, index: 0, opened: [], phase: queue.length ? 'away' : 'done' };
}

export function sequenceReducer(s: ShareSequence, action: ShareSequenceAction): ShareSequence {
  if (s.phase === 'done') return s;
  const current = s.queue[s.index];
  const advance = (opened: readonly string[]): ShareSequence => {
    const index = s.index + 1;
    return { ...s, index, opened, phase: index >= s.queue.length ? 'done' : 'next' };
  };
  switch (action.type) {
    case 'opened':
      // "Open WhatsApp" for the next person.
      return { ...s, phase: 'away' };
    case 'returned':
      if (s.phase !== 'away' || !current) return s;
      return advance(s.opened.includes(current) ? s.opened : [...s.opened, current]);
    case 'skip':
      if (s.phase !== 'next') return s;
      return advance(s.opened);
    case 'failed':
      return s.phase === 'away' ? { ...s, phase: 'next' } : s;
  }
}

/** The person to open next (Next: {name}), or null. */
export function sequenceCurrent(s: ShareSequence): string | null {
  return s.phase === 'done' ? null : (s.queue[s.index] ?? null);
}

/** "1 of 2 sent". */
export function sequenceProgress(s: ShareSequence): string {
  return fmt(SS.progress, { n: s.opened.length, m: s.queue.length });
}
