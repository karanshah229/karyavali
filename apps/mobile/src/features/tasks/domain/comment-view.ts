import {
  mentionToken,
  parseMentions,
  commentSegments,
  type CommentThread,
} from '@karyavali/shared';

/**
 * Pure helpers for T3 Comments (ux-spec 12.4.6–12.4.8): which threads and replies are shown,
 * and the composer's mention tokens. In the field a mention reads "@Amit"; the stored body has
 * `@{personId}` so every viewer sees their own name for that person (L2).
 */

/** Latest top-level comments shown before "Show earlier comments ({n})". */
export const COMMENTS_PAGE = 20;
/** Replies above this count collapse to "Show {n} earlier replies" + the latest 2. */
export const REPLIES_COLLAPSE_OVER = 3;
export const REPLIES_SHOWN_COLLAPSED = 2;
/** Max mentions per comment (12.4.7). */
export const MAX_MENTIONS = 10;
/** Max comment length in the composer and the counter threshold (12.4.7). */
export const COMMENT_MAX = 4000;
export const COUNTER_FROM = 3800;

export function visibleThreads<C>(
  threads: readonly CommentThread<C>[],
  showAll: boolean,
): { shown: CommentThread<C>[]; hidden: number } {
  if (showAll || threads.length <= COMMENTS_PAGE) return { shown: [...threads], hidden: 0 };
  return { shown: threads.slice(-COMMENTS_PAGE), hidden: threads.length - COMMENTS_PAGE };
}

export function visibleReplies<C>(
  replies: readonly C[],
  expanded: boolean,
): { shown: C[]; hidden: number } {
  if (expanded || replies.length <= REPLIES_COLLAPSE_OVER)
    return { shown: [...replies], hidden: 0 };
  return {
    shown: replies.slice(-REPLIES_SHOWN_COLLAPSED),
    hidden: replies.length - REPLIES_SHOWN_COLLAPSED,
  };
}

// ---------------------------------------------------------------- composer mentions

export type ComposerMention = { personId: string; name: string };

export type ComposerState = { text: string; mentions: ComposerMention[] };

/** Ranges of each mention token ("@Name") in the text, in order; tokens no longer intact are dropped. */
export function mentionRanges(
  state: ComposerState,
): { mention: ComposerMention; start: number; end: number }[] {
  const out: { mention: ComposerMention; start: number; end: number }[] = [];
  let from = 0;
  for (const mention of state.mentions) {
    const token = `@${mention.name}`;
    const at = state.text.indexOf(token, from);
    if (at < 0) continue;
    out.push({ mention, start: at, end: at + token.length });
    from = at + token.length;
  }
  return out;
}

/**
 * The "@query" being typed at the cursor: "@" at the start of a word, then letters with no space.
 * Null when the suggestion list should be closed.
 */
export function mentionQuery(
  text: string,
  cursor: number,
): { start: number; query: string } | null {
  const before = text.slice(0, cursor);
  const at = before.lastIndexOf('@');
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1] ?? '')) return null;
  const query = before.slice(at + 1);
  if (/\s/.test(query)) return null;
  return { start: at, query };
}

/** Replaces "@que" (from `start` to `cursor`) with the token "@Name " and records the mention. */
export function insertMention(
  state: ComposerState,
  start: number,
  cursor: number,
  person: ComposerMention,
): ComposerState & { cursor: number } {
  const token = `@${person.name} `;
  const text = state.text.slice(0, start) + token + state.text.slice(cursor);
  // Keep mentions in text order.
  const before = mentionRanges(state).filter((r) => r.end <= start).length;
  const mentions = [...state.mentions];
  mentions.splice(before, 0, person);
  return { text, mentions, cursor: start + token.length };
}

/**
 * Applies a text change. A deletion that touches a token removes the whole token (backspace
 * deletes "@Amit" at once); edits that break a token in other ways drop that mention.
 */
export function applyTextChange(state: ComposerState, next: string): ComposerState {
  const prev = state.text;
  if (next === prev) return state;
  let p = 0;
  while (p < prev.length && p < next.length && prev[p] === next[p]) p++;
  let s = 0;
  while (
    s < prev.length - p &&
    s < next.length - p &&
    prev[prev.length - 1 - s] === next[next.length - 1 - s]
  )
    s++;
  const delStart = p;
  const delEnd = prev.length - s;
  const inserted = next.slice(p, next.length - s);
  const ranges = mentionRanges(state);
  const touched = ranges.filter((r) =>
    delEnd > delStart
      ? r.start < delEnd && r.end > delStart
      : r.start < delStart && r.end > delStart,
  );
  if (touched.length === 0) {
    const text = next;
    return {
      text,
      mentions: mentionRanges({ text, mentions: state.mentions }).map((r) => r.mention),
    };
  }
  if (inserted === '' && delEnd > delStart) {
    const from = Math.min(delStart, ...touched.map((r) => r.start));
    const to = Math.max(delEnd, ...touched.map((r) => r.end));
    const text = prev.slice(0, from) + prev.slice(to);
    return {
      text,
      mentions: state.mentions.filter((m) => !touched.some((r) => r.mention === m)),
    };
  }
  return {
    text: next,
    mentions: state.mentions.filter((m) => !touched.some((r) => r.mention === m)),
  };
}

/** The stored body: each "@Name" token becomes `@{personId}`. */
export function toStoredBody(state: ComposerState): string {
  let out = '';
  let last = 0;
  for (const r of mentionRanges(state)) {
    out += state.text.slice(last, r.start) + mentionToken(r.mention.personId);
    last = r.end;
  }
  return out + state.text.slice(last);
}

/** Composer state from a stored body (edit mode, reply pre-fill). */
export function fromStoredBody(body: string, nameOf: (personId: string) => string): ComposerState {
  let text = '';
  const mentions: ComposerMention[] = [];
  for (const seg of commentSegments(body)) {
    if (seg.kind === 'text') text += seg.text;
    else {
      const name = nameOf(seg.personId);
      mentions.push({ personId: seg.personId, name });
      text += `@${name}`;
    }
  }
  return { text, mentions };
}

/** Mentioned people of a composer state, unique, in order. */
export function mentionedIds(state: ComposerState): string[] {
  return parseMentions(toStoredBody(state));
}
