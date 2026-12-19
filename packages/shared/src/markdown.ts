/**
 * Markdown for task notes (ux-spec T9, data-model "description is light markdown"; KD-11) and
 * comments (KD-29). A GitHub-style subset, stored as plain text and rendered when shown:
 * - blocks: `#`–`####` headings (`#####` and deeper show as level 4), `- ` / `* ` bullets,
 *   `1. ` numbered items, `- [ ]` / `- [x]` task items (shown, not ticked from the notes),
 *   two spaces of indent per list level (up to 3 levels deep), `> ` quotes, ``` code blocks,
 *   and `---` rules;
 * - inline: `**bold**`, `_italic_` / `*italic*`, `~~strikethrough~~`, `` `code` ``,
 *   `[text](https://…)` links and web addresses found in plain text.
 * Not supported (shown as typed): tables, images, HTML, footnotes. See decisions-log 2026-12-18.
 * Pure TypeScript: the app renders it (MarkdownView), the server only strips it for previews.
 */

export type Marks = { bold?: true; italic?: true; strike?: true };

export type Inline =
  | ({ kind: 'text'; text: string } & Marks)
  | ({ kind: 'link'; text: string; url: string } & Marks)
  | ({ kind: 'code'; text: string } & Marks);

export type HeadingLevel = 1 | 2 | 3 | 4;

export type Block =
  | { kind: 'heading'; level: HeadingLevel; inlines: Inline[] }
  | { kind: 'bullet'; depth: number; inlines: Inline[] }
  | { kind: 'numbered'; depth: number; number: number; inlines: Inline[] }
  | { kind: 'task'; depth: number; checked: boolean; inlines: Inline[] }
  | { kind: 'quote'; inlines: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'rule' }
  | { kind: 'paragraph'; inlines: Inline[] }
  | { kind: 'blank' };

/** Deepest list level shown (0-based): GitHub nests further, but phones are narrow. */
export const MAX_LIST_DEPTH = 3;

const LINK_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+[^\s<>().,;:!?'"]/gi;

function linkify(text: string, marks: Marks, out: Inline[]) {
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    const index = m.index ?? 0;
    if (index > last) out.push({ kind: 'text', text: text.slice(last, index), ...marks });
    const raw = m[0];
    const url = raw.startsWith('www.') ? `https://${raw}` : raw;
    out.push({ kind: 'link', text: raw, url, ...marks });
    last = index + raw.length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last), ...marks });
}

/** Only web and mail addresses become links: never `javascript:` or app-internal schemes. */
export function safeUrl(raw: string): string | null {
  const url = raw.trim();
  if (/^https?:\/\/\S+$/i.test(url) || /^mailto:\S+$/i.test(url)) return url;
  if (/^www\.\S+$/i.test(url)) return `https://${url}`;
  return null;
}

/**
 * One alternation, tried left to right at each position:
 * 1 code · 2,3 [text](url) · 4 **bold** · 5 ~~strike~~ · 6,7 _italic_ (not inside a word, so
 * snake_case stays as typed) · 8 *italic* (no space just inside the stars, so `2 * 3 * 4` stays).
 */
const INLINE_RE =
  /`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|~~(.+?)~~|(^|[^A-Za-z0-9_])_([^_\s](?:[^_]*?[^_\s])?)_(?![A-Za-z0-9_])|\*([^*\s](?:[^*]*?[^*\s])?)\*/g;

function inlineInto(line: string, marks: Marks, out: Inline[]) {
  let last = 0;
  for (const m of line.matchAll(INLINE_RE)) {
    let index = m.index ?? 0;
    if (m[6] !== undefined) index += m[6].length; // the character before `_` is plain text
    if (index > last) linkify(line.slice(last, index), marks, out);
    if (m[1] !== undefined) out.push({ kind: 'code', text: m[1], ...marks });
    else if (m[2] !== undefined) {
      const url = safeUrl(m[3] as string);
      if (url) out.push({ kind: 'link', text: m[2], url, ...marks });
      else linkify(m[0], marks, out);
    } else if (m[4] !== undefined) inlineInto(m[4], { ...marks, bold: true }, out);
    else if (m[5] !== undefined) inlineInto(m[5], { ...marks, strike: true }, out);
    else if (m[7] !== undefined) inlineInto(m[7], { ...marks, italic: true }, out);
    else inlineInto(m[8] as string, { ...marks, italic: true }, out);
    last = (m.index ?? 0) + m[0].length;
  }
  if (last < line.length) linkify(line.slice(last), marks, out);
}

/** Splits a line into runs of text, links and code, each with its bold / italic / strike marks. */
export function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  inlineInto(line, {}, out);
  // Neighbouring runs with the same marks merge (a link or code run never merges).
  const merged: Inline[] = [];
  for (const run of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.kind === 'text' && run.kind === 'text' && sameMarks(prev, run)) {
      merged[merged.length - 1] = { ...prev, text: prev.text + run.text };
    } else merged.push(run);
  }
  return merged;
}

function sameMarks(a: Marks, b: Marks) {
  return a.bold === b.bold && a.italic === b.italic && a.strike === b.strike;
}

/** List depth from leading spaces: two per level (tabs count as four), capped at 3. */
function depthOf(indent: string): number {
  const width = indent.replace(/\t/g, '    ').length;
  return Math.min(MAX_LIST_DEPTH, Math.floor(width / 2));
}

const FENCE_RE = /^\s{0,3}(```|~~~)/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] as string;
    let m: RegExpMatchArray | null;
    if ((m = line.match(FENCE_RE))) {
      // A code block runs to its closing fence, or to the end of the notes.
      const fence = m[1] as string;
      const body: string[] = [];
      let j = i + 1;
      while (j < lines.length && !(lines[j] as string).trimStart().startsWith(fence)) {
        body.push(lines[j] as string);
        j += 1;
      }
      blocks.push({ kind: 'code', text: body.join('\n') });
      i = j;
    } else if (!line.trim()) {
      if (blocks.length > 0 && blocks[blocks.length - 1]?.kind !== 'blank')
        blocks.push({ kind: 'blank' });
    } else if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/))) {
      const level = Math.min(4, (m[1] as string).length) as HeadingLevel;
      blocks.push({ kind: 'heading', level, inlines: parseInline(m[2] as string) });
    } else if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ kind: 'rule' });
    } else if ((m = line.match(/^(\s*)[-*+•]\s+\[([ xX])\]\s+(.*)$/))) {
      blocks.push({
        kind: 'task',
        depth: depthOf(m[1] as string),
        checked: m[2] !== ' ',
        inlines: parseInline(m[3] as string),
      });
    } else if ((m = line.match(/^(\s*)[-*+•]\s+(.*)$/))) {
      blocks.push({
        kind: 'bullet',
        depth: depthOf(m[1] as string),
        inlines: parseInline(m[2] as string),
      });
    } else if ((m = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/))) {
      blocks.push({
        kind: 'numbered',
        depth: depthOf(m[1] as string),
        number: Number(m[2]),
        inlines: parseInline(m[3] as string),
      });
    } else if ((m = line.match(/^\s{0,3}>\s?(.*)$/))) {
      // Nested quotes (`> >`) show as one level.
      const text = (m[1] as string).replace(/^(?:>\s?)+/, '');
      blocks.push({ kind: 'quote', inlines: parseInline(text) });
    } else {
      blocks.push({ kind: 'paragraph', inlines: parseInline(line) });
    }
  }
  while (blocks[blocks.length - 1]?.kind === 'blank') blocks.pop();
  return blocks;
}

/** Plain text of notes (screen readers, search). */
export function markdownToPlain(source: string): string {
  return parseMarkdown(source)
    .map((b) => {
      if (b.kind === 'blank' || b.kind === 'rule') return '';
      if (b.kind === 'code') return b.text;
      const text = b.inlines.map((i) => i.text).join('');
      const indent = 'depth' in b ? '  '.repeat(b.depth) : '';
      if (b.kind === 'bullet') return `${indent}• ${text}`;
      if (b.kind === 'numbered') return `${indent}${b.number}. ${text}`;
      if (b.kind === 'task') return `${indent}${b.checked ? '☑' : '☐'} ${text}`;
      return text;
    })
    .join('\n');
}

/**
 * One-line previews (KD-29): the text with the markdown syntax taken out, so no raw `##`, `**` or
 * `- ` shows in History details, Inbox lines, pushes or screen-reader labels. `## Done` → `Done`,
 * `**x**` → `x`, `- item` → `item`, `[text](url)` → `text`; numbered items keep their number,
 * code keeps its text, rules and blank lines go. Blocks stay on their own lines (callers that
 * need one line collapse the whitespace, as `excerptOf` does).
 */
export function stripMarkdown(source: string): string {
  return parseMarkdown(source)
    .flatMap((b) => {
      if (b.kind === 'blank' || b.kind === 'rule') return [];
      if (b.kind === 'code') return b.text ? [b.text] : [];
      const text = b.inlines.map((i) => i.text).join('');
      if (b.kind === 'numbered') return [`${b.number}. ${text}`];
      return [text];
    })
    .join('\n');
}
