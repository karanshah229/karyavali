/**
 * T11 Share on WhatsApp: the message, wa.me links and the per-person sequence (ux-spec 12.6, F5,
 * features/whatsapp-share.md). Pure, unit-tested (whatsapp-message.test.ts).
 */
import { LINKS } from '@/constants/links';
import { fmt } from '@/i18n';

import { shareStrings as SS } from '../share-strings';

/** The app's URL scheme (app.config.ts `scheme`). */
export const APP_SCHEME = 'karyavali';

/**
 * Deep link to a task for people on Karyavali. TODO(open point): a custom scheme is not
 * linkified by WhatsApp; switch to an https app link once a domain exists (whatsapp-share.md).
 */
export function taskDeepLink(projectId: string, taskId: string): string {
  return `${APP_SCHEME}://project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`;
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
 * The message (whatsapp-share.md format). `greetingName` null = generic message (no greeting).
 * `alsoAssigned` = the other assignees' names for this recipient. A line is left out when empty.
 */
export function buildShareMessage(
  task: ShareTaskInfo,
  opts: { greetingName: string | null; alsoAssigned: readonly string[]; lastLine: string },
): string {
  const blocks: string[][] = [];
  if (opts.greetingName) blocks.push([fmt(SS.message.greeting, { name: opts.greetingName })]);
  const details: string[] = [];
  details.push(task.shortId ? `*${task.title}*  (${task.shortId})` : `*${task.title}*`);
  if (task.projectName) details.push(fmt(SS.message.project, { name: task.projectName }));
  const duePriority = [
    task.dueText ? fmt(SS.message.due, { date: task.dueText }) : null,
    task.priorityLabel ? fmt(SS.message.priority, { level: task.priorityLabel }) : null,
  ].filter((s): s is string => !!s);
  if (duePriority.length) details.push(duePriority.join('  ·  '));
  if (task.statusName) details.push(fmt(SS.message.status, { name: task.statusName }));
  if (task.blockedBy.length)
    details.push(fmt(SS.message.blockedBy, { names: task.blockedBy.join(', ') }));
  if (opts.alsoAssigned.length)
    details.push(fmt(SS.message.alsoAssigned, { names: opts.alsoAssigned.join(', ') }));
  blocks.push(details);
  const excerpt = descriptionExcerpt(task.description);
  if (excerpt) blocks.push([`"${excerpt}"`]);
  blocks.push([opts.lastLine]);
  return blocks.map((b) => b.join('\n')).join('\n\n');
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
): string {
  return buildShareMessage(task, {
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
): string {
  return buildShareMessage(task, {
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
