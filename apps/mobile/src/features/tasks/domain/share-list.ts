/**
 * Several tasks in one WhatsApp message (KD-89, KD-98, features/whatsapp-share.md): who gets which
 * tasks, the text, and splitting a list that is too long for one link. Pure, unit-tested
 * (share-list.test.ts).
 */
import { renderShareTemplate, shareVariablesIn, splitShareTemplate } from '@karyavali/shared';

import { LINKS } from '@/constants/links';
import { fmt, formatNumber, plural } from '@/i18n';

import {
  lastLineFor,
  shareValues,
  whatsAppUrl,
  type ShareRecipient,
  type ShareTaskInfo,
} from './whatsapp-message';
import { shareStrings as SS } from '../share-strings';

/**
 * Longest `wa.me` link, counted as it is sent (a Hindi letter takes 9 characters there). WhatsApp
 * names no limit. In a browser wa.me hands the text over to the desktop app with a link of its own,
 * and Chrome on Windows drops those above 2,048 characters; ours stays below with room for what
 * wa.me adds. On a phone WhatsApp takes the link from the app itself, so it may be longer.
 */
export const SHARE_URL_MAX = { web: 1900, phone: 4000 } as const;

export type ShareListTask = ShareTaskInfo & {
  projectId: string;
  taskId: string;
  link: string;
  assigneeIds: readonly string[];
  /** Every assignee's name, the viewer included (for "Also assigned"). */
  assigneeNames: readonly { personId: string; name: string }[];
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
  /** Some task alone was too long for a link, so its text goes on in the next message. */
  continued: boolean;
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

/** Without what `encodeURIComponent` refuses (half of an emoji). */
const sendable = (text: string) => text.replace(/[\uD800-\uDFFF]/gu, '\uFFFD');

/** One line. */
const cleanTitle = (title: string) => sendable(title.replace(/\s+/g, ' ').trim());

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

/** What a message says once, and how it writes a task. */
type Wording = { intro: string; outro: string; entryOf(n: number, task: ShareListTask): string };

/** The simple list: "Hi Amit,", then title, due date and link of each task. */
function simpleWording(recipient: ShareRecipient | null, appLink: string): Wording {
  return {
    intro: recipient ? fmt(SS.message.greeting, { name: recipient.name }) : '',
    outro: recipient?.dormant ? fmt(SS.list.install, { appLink }) : '',
    entryOf: (n, task) => entry(n, cleanTitle(task.title), task, !recipient?.dormant),
  };
}

/** A template (KD-98): its greeting and closing words once, the rest for each task. */
function templateWording(body: string, recipient: ShareRecipient | null, appLink: string): Wording {
  const simple = simpleWording(recipient, appLink);
  const parts = splitShareTemplate(body);
  const once = (text: string) =>
    sendable(renderShareTemplate(text, { name: recipient?.name ?? null }));
  // The install line is the same for every task, so it is said once, where the template has a link.
  const install = shareVariablesIn(parts.task).includes('link') ? simple.outro : '';
  return {
    intro: once(parts.intro),
    outro: [once(parts.outro), install].filter(Boolean).join('\n\n'),
    entryOf: (n, task) => {
      const text = renderShareTemplate(
        parts.task,
        shareValues(task, {
          greetingName: recipient?.name ?? null,
          alsoAssigned: task.assigneeNames
            .filter((a) => a.personId !== recipient?.personId)
            .map((a) => a.name),
          lastLine: recipient?.dormant ? '' : lastLineFor(null, task.link),
        }),
      );
      // Nothing about this task in the template: it must not be missing from the message.
      return text ? `${n}. ${sendable(text)}` : simple.entryOf(n, task);
    },
  };
}

function frame(args: {
  recipient: ShareRecipient | null;
  count: number;
  /** "(1/2)", or null when everything is in one message. */
  part: string | null;
  /** Before the first and after the last task; empty in the other parts. */
  intro: string;
  outro: string;
  entries: readonly string[];
}): string {
  const { recipient, count, part } = args;
  const head = plural(
    count,
    recipient
      ? { one: SS.list.forYouOne, other: SS.list.forYou }
      : { one: SS.list.anyoneOne, other: SS.list.anyone },
  );
  return [args.intro, `${head}${part ? ` ${part}` : ''}:`, ...args.entries, args.outro]
    .filter(Boolean)
    .join('\n\n');
}

const partLabel = (part: number, parts: number) => `(${formatNumber(part)}/${formatNumber(parts)})`;

/**
 * The messages for one person (`null`: for any chat). Every task is in exactly one of them: a list
 * too long for `maxUrl` goes on in the next message, numbered "(1/2)". Only for a task that is too
 * long all by itself the title is cut or, with a template (`body`), the text goes on in the next.
 */
export function shareListFor(
  tasks: readonly ShareListTask[],
  recipient: ShareRecipient | null,
  maxUrl: number,
  { body = null, appLink = LINKS.appLink }: { body?: string | null; appLink?: string } = {},
): ShareList {
  const count = tasks.length;
  const withLink = !recipient?.dormant;
  const wording =
    body === null ? simpleWording(recipient, appLink) : templateWording(body, recipient, appLink);
  let { intro, outro } = wording;
  // Everything but the tasks, at its longest, so any part fits whatever its number (a long text
  // can take more parts than there are tasks).
  const roomWith = (once: { intro: string; outro: string }) =>
    maxUrl -
    whatsAppUrl(
      frame({
        recipient,
        count,
        part: body === null ? partLabel(count, count) : partLabel(count + 99, count + 99),
        ...once,
        entries: [],
      }),
      recipient?.phoneE164,
    ).length;
  const gap = encodedLength('\n\n');

  let shortened = false;
  let continued = false;
  let room = roomWith({ intro, outro });
  const chunks: { tasks: ShareListTask[]; entries: string[] }[] = [];
  let used = 0;
  const add = (text: string, task?: ShareListTask) => {
    const size = encodedLength(text) + gap;
    let chunk = chunks[chunks.length - 1];
    if (!chunk || used + size > room) {
      chunk = { tasks: [], entries: [] };
      chunks.push(chunk);
      used = 0;
    }
    if (task && !chunk.tasks.includes(task)) chunk.tasks.push(task);
    chunk.entries.push(text);
    used += size;
  };

  // A template's own words can be as long as a message: then they are sent like the tasks, in
  // pieces, instead of being left room for in every part.
  const bare = roomWith({ intro: '', outro: '' });
  let closing = '';
  if (body !== null && room < bare / 2) {
    room = bare;
    for (const piece of inPieces(intro, room - gap)) add(piece);
    closing = outro;
    intro = '';
    outro = '';
  }
  tasks.forEach((task, i) => {
    const text = wording.entryOf(i + 1, task);
    if (encodedLength(text) + gap <= room) return add(text, task);
    if (body !== null) {
      continued = true;
      for (const piece of inPieces(text, room - gap)) add(piece, task);
      return;
    }
    const spare = room - gap - encodedLength(entry(i + 1, '…', task, withLink));
    shortened = true;
    add(entry(i + 1, `${cutTo(cleanTitle(task.title), spare)}…`, task, withLink), task);
  });
  for (const piece of inPieces(closing, room - gap)) add(piece);

  const parts = chunks.length;
  return {
    shortened,
    continued,
    stops: chunks.map((chunk, i) => ({
      key: `${recipient?.personId ?? ''}|${i + 1}`,
      recipient,
      tasks: chunk.tasks,
      part: i + 1,
      parts,
      text: frame({
        recipient,
        count,
        part: parts > 1 ? partLabel(i + 1, parts) : null,
        intro: i === 0 ? intro : '',
        outro: i === parts - 1 ? outro : '',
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

/** `text` in pieces of at most `max` characters in a link, cut at a line, else at a space. */
function inPieces(text: string, max: number): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (encodedLength(rest) > max) {
    const start = cutTo(rest, max);
    // The end of `start` counts too, when a line or a word ends right there.
    const cutAt = (mark: string) => `${start}${rest.charAt(start.length)}`.lastIndexOf(mark);
    const at = [cutAt('\n'), cutAt(' ')].find((i) => i > 0) ?? start.length;
    const piece = start.slice(0, at);
    if (!piece) break;
    pieces.push(piece.trimEnd());
    rest = rest.slice(piece.length).trimStart();
  }
  return rest ? [...pieces, rest] : pieces;
}

/** The whole list as one text, for the clipboard and the share sheet: no link, so no limit. */
export function shareListText(tasks: readonly ShareListTask[], body: string | null = null): string {
  return shareListFor(tasks, null, Infinity, { body }).stops[0]?.text ?? '';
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
      // A very long task can be in two messages to the same person.
      if (record?.personIds.includes(recipient.personId)) continue;
      if (record) record.personIds.push(recipient.personId);
      else records.set(key, { projectId, taskId, personIds: [recipient.personId] });
    }
  }
  return [...records.values()];
}
