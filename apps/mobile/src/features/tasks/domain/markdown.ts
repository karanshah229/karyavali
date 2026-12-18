/**
 * Markdown for task notes (ux-spec T9, data-model "description is light markdown"; KD-11).
 * A GitHub-style subset, stored as plain text and rendered when editing ends:
 * - blocks: `#`–`####` headings (`#####` and deeper show as level 4), `- ` / `* ` bullets,
 *   `1. ` numbered items, `- [ ]` / `- [x]` task items (shown, not ticked from the notes),
 *   two spaces of indent per list level (up to 3 levels deep), `> ` quotes, ``` code blocks,
 *   and `---` rules;
 * - inline: `**bold**`, `_italic_` / `*italic*`, `~~strikethrough~~`, `` `code` ``,
 *   `[text](https://…)` links and web addresses found in plain text.
 * Not supported (shown as typed): tables, images, HTML, footnotes. See decisions-log 2026-12-18.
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

// ---------- editor toolbar transforms ----------

export type Selection = { start: number; end: number };
export type EditResult = { text: string; selection: Selection };
export type LineFormat = 'bulleted' | 'numbered' | 'h1' | 'h2' | 'h3' | 'h4';
export type Format = 'bold' | 'italic' | LineFormat;

/** The smallest change that turns `before` into `after`: what replaced which range. */
export type Replacement = { start: number; end: number; insert: string };

export function diffText(before: string, after: string): Replacement {
  let start = 0;
  const max = Math.min(before.length, after.length);
  while (start < max && before[start] === after[start]) start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return { start, end: endBefore, insert: after.slice(start, endAfter) };
}

function wrap(text: string, sel: Selection, marker: string): EditResult {
  const { start, end } = sel;
  const before = text.slice(0, start);
  const middle = text.slice(start, end);
  const after = text.slice(end);
  // Already wrapped: unwrap.
  if (before.endsWith(marker) && after.startsWith(marker)) {
    return {
      text: before.slice(0, -marker.length) + middle + after.slice(marker.length),
      selection: { start: start - marker.length, end: end - marker.length },
    };
  }
  return {
    text: before + marker + middle + marker + after,
    selection: { start: start + marker.length, end: end + marker.length },
  };
}

const BULLET = /^\s*[-*+•]\s+(?:\[[ xX]\]\s+)?/;
const NUMBER = /^\s*\d+[.)]\s+/;
const HEADING = /^#{1,6}\s+/;

/** Heading level of a line (0: not a heading). */
export function headingLevelOf(line: string): number {
  const m = line.match(/^(#{1,6})\s/);
  return m ? Math.min(4, (m[1] as string).length) : 0;
}

/** The line the cursor is on (for showing which heading level is active). */
export function lineAt(text: string, at: number): string {
  const start = text.lastIndexOf('\n', Math.max(0, at - 1)) + 1;
  const next = text.indexOf('\n', at);
  return text.slice(start, next === -1 ? text.length : next);
}

function hasFormat(line: string, format: LineFormat): boolean {
  if (format === 'bulleted') return BULLET.test(line);
  if (format === 'numbered') return NUMBER.test(line);
  return headingLevelOf(line) === Number(format.slice(1));
}

/** Toggles a line prefix on every line touched by the selection. */
function prefixLines(text: string, sel: Selection, format: LineFormat): EditResult {
  const lineStart = text.lastIndexOf('\n', Math.max(0, sel.start - 1)) + 1;
  const nextBreak = text.indexOf('\n', sel.end);
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const allHave = lines.every((l) => hasFormat(l, format));
  let n = 0;
  const changed = lines.map((line) => {
    const stripped = line.replace(BULLET, '').replace(NUMBER, '').replace(HEADING, '');
    if (allHave) return stripped;
    n += 1;
    if (format === 'bulleted') return `- ${stripped}`;
    if (format === 'numbered') return `${n}. ${stripped}`;
    return `${'#'.repeat(Number(format.slice(1)))} ${stripped}`;
  });
  const replaced = changed.join('\n');
  const delta = replaced.length - (lineEnd - lineStart);
  const startShift = changed[0]!.length - lines[0]!.length;
  return {
    text: text.slice(0, lineStart) + replaced + text.slice(lineEnd),
    selection: {
      start: Math.max(lineStart, sel.start + startShift),
      end: Math.max(lineStart, sel.end + delta),
    },
  };
}

export function applyFormat(text: string, sel: Selection, format: Format): EditResult {
  const safe = {
    start: Math.max(0, Math.min(sel.start, sel.end, text.length)),
    end: Math.min(text.length, Math.max(sel.start, sel.end)),
  };
  if (format === 'bold') return wrap(text, safe, '**');
  if (format === 'italic') return wrap(text, safe, '_');
  return prefixLines(text, safe, format);
}

/** Puts `insert` in place of the selection; the cursor lands after it. */
export function insertAt(text: string, sel: Selection, insert: string): EditResult {
  const start = Math.max(0, Math.min(sel.start, sel.end, text.length));
  const end = Math.min(text.length, Math.max(sel.start, sel.end));
  const at = start + insert.length;
  return {
    text: text.slice(0, start) + insert + text.slice(end),
    selection: { start: at, end: at },
  };
}
