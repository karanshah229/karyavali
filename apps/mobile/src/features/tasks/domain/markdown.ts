/**
 * Editor toolbar transforms for the notes (KD-11). The markdown subset itself (parser, plain
 * text) lives in @karyavali/shared so comments (KD-29) and the server's previews use the same one.
 */
export {
  MAX_LIST_DEPTH,
  markdownToPlain,
  parseInline,
  parseMarkdown,
  safeUrl,
  stripMarkdown,
  type Block,
  type HeadingLevel,
  type Inline,
  type Marks,
} from '@karyavali/shared';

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
