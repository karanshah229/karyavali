/**
 * Several tasks in one WhatsApp message (KD-89, features/whatsapp-share.md): who gets which tasks,
 * the text, and splitting a list that is too long for one link. Pure, unit-tested
 * (share-list.test.ts).
 */
import { LINKS } from '@/constants/links';
import { fmt, formatNumber, plural } from '@/i18n';

import { whatsAppUrl, type ShareRecipient } from './whatsapp-message';
import { shareStrings as SS } from '../share-strings';

/**
 * Longest `wa.me` link, counted as it is sent (a Hindi letter takes 9 characters there). WhatsApp
 * names no limit. In a browser wa.me hands the text over to the desktop app with a link of its own,
 * and Chrome on Windows drops those above 2,048 characters; ours stays below with room for what
 * wa.me adds. On a phone WhatsApp takes the link from the app itself, so it may be longer.
 */
export const SHARE_URL_MAX = { web: 1900, phone: 4000 } as const;

export type ShareListTask = {
  projectId: string;
  taskId: string;
  title: string;
  /** "Fri 5 Dec", "Today"… or null. */
  dueText: string | null;
  link: string;
  assigneeIds: readonly string[];
};

/** One WhatsApp chat to open: a person's list, or one of its numbered parts. */
export type ShareStop = {
  key: string;
  /** null = "Send without choosing a person": the chat is picked in WhatsApp. */
  recipient: ShareRecipient | null;
  tasks: readonly ShareListTask[];
  /** 1-based. */
  part: number;
  parts: number;
  text: string;
};

export type ShareList = {
  stops: ShareStop[];
  /** Some titles were cut, because the task alone was too long for a link. */
  shortened: boolean;
};

/** The people on the tasks except the viewer, each with their tasks; in the order of the tasks. */
export function tasksByPerson(
  tasks: readonly ShareListTask[],
  viewerId: string,
): Map<string, ShareListTask[]> {
  const byPerson = new Map<string, ShareListTask[]>();
  for (const task of tasks) {
    for (const id of new Set(task.assigneeIds)) {
      if (id === viewerId) continue;
      const theirs = byPerson.get(id);
      if (theirs) theirs.push(task);
      else byPerson.set(id, [task]);
    }
  }
  return byPerson;
}

/** One line, and nothing `encodeURIComponent` refuses (half of an emoji). */
const cleanTitle = (title: string) =>
  title
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\uD800-\uDFFF]/gu, '\uFFFD');

const encodedLength = (text: string) => encodeURIComponent(text).length;

function entry(n: number, title: string, task: ShareListTask, withLink: boolean): string {
  return [
    `${n}. *${title}*`,
    task.dueText ? fmt(SS.message.due, { date: task.dueText }) : null,
    // Someone not on Karyavali yet can't open it: they get the install line at the end.
    withLink ? task.link : null,
  ]
    .filter(Boolean)
    .join('\n');
}

function frame(args: {
  recipient: ShareRecipient | null;
  count: number;
  /** "(1/2)", or null when everything is in one message. */
  part: string | null;
  first: boolean;
  last: boolean;
  entries: readonly string[];
  appLink: string;
}): string {
  const { recipient, count, part } = args;
  const head = plural(
    count,
    recipient
      ? { one: SS.list.forYouOne, other: SS.list.forYou }
      : { one: SS.list.anyoneOne, other: SS.list.anyone },
  );
  return [
    recipient && args.first ? fmt(SS.message.greeting, { name: recipient.name }) : null,
    `${head}${part ? ` ${part}` : ''}:`,
    ...args.entries,
    recipient?.dormant && args.last ? fmt(SS.list.install, { appLink: args.appLink }) : null,
  ]
    .filter((s) => s !== null)
    .join('\n\n');
}

const partLabel = (part: number, parts: number) => `(${formatNumber(part)}/${formatNumber(parts)})`;

/**
 * The messages for one person (`null`: for any chat). Every task is in exactly one of them: a list
 * too long for `maxUrl` goes on in the next message, numbered "(1/2)". Only a task that is too long
 * all by itself gets its title cut.
 */
export function shareListFor(
  tasks: readonly ShareListTask[],
  recipient: ShareRecipient | null,
  maxUrl: number,
  appLink: string = LINKS.appLink,
): ShareList {
  const count = tasks.length;
  const withLink = !recipient?.dormant;
  const base = { recipient, count, appLink };
  // Everything but the tasks, at its longest, so any part fits whatever its number.
  const empty = frame({
    ...base,
    part: partLabel(count, count),
    first: true,
    last: true,
    entries: [],
  });
  const room = maxUrl - whatsAppUrl(empty, recipient?.phoneE164).length;
  const gap = encodedLength('\n\n');

  let shortened = false;
  const chunks: { tasks: ShareListTask[]; entries: string[] }[] = [];
  let used = 0;
  tasks.forEach((task, i) => {
    const title = cleanTitle(task.title);
    let text = entry(i + 1, title, task, withLink);
    let size = encodedLength(text) + gap;
    if (size > room) {
      const spare = room - gap - encodedLength(entry(i + 1, '…', task, withLink));
      const cut = cutTo(title, spare);
      shortened = true;
      text = entry(i + 1, `${cut}…`, task, withLink);
      size = encodedLength(text) + gap;
    }
    if (chunks.length === 0 || used + size > room) {
      chunks.push({ tasks: [], entries: [] });
      used = 0;
    }
    const chunk = chunks[chunks.length - 1];
    chunk?.tasks.push(task);
    chunk?.entries.push(text);
    used += size;
  });

  const parts = chunks.length;
  return {
    shortened,
    stops: chunks.map((chunk, i) => ({
      key: `${recipient?.personId ?? ''}|${i + 1}`,
      recipient,
      tasks: chunk.tasks,
      part: i + 1,
      parts,
      text: frame({
        ...base,
        part: parts > 1 ? partLabel(i + 1, parts) : null,
        first: i === 0,
        last: i === parts - 1,
        entries: chunk.entries,
      }),
    })),
  };
}

/** The start of `text` that takes at most `max` characters in a link. */
function cutTo(text: string, max: number): string {
  let out = '';
  let size = 0;
  for (const char of text) {
    size += encodedLength(char);
    if (size > max) break;
    out += char;
  }
  return out.trimEnd();
}

/** The whole list as one text, for the clipboard and the share sheet: no link, so no limit. */
export function shareListText(tasks: readonly ShareListTask[]): string {
  return shareListFor(tasks, null, Infinity).stops[0]?.text ?? '';
}

/** History records of the chats WhatsApp was opened for: one per task, with everyone who got it. */
export function shareRecords(
  opened: readonly ShareStop[],
): { projectId: string; taskId: string; personIds: string[] }[] {
  const records = new Map<string, { projectId: string; taskId: string; personIds: string[] }>();
  for (const { recipient, tasks } of opened) {
    if (!recipient) continue;
    for (const { projectId, taskId } of tasks) {
      const key = `${projectId}/${taskId}`;
      const record = records.get(key);
      if (record) record.personIds.push(recipient.personId);
      else records.set(key, { projectId, taskId, personIds: [recipient.personId] });
    }
  }
  return [...records.values()];
}
