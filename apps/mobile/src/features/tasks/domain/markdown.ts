/**
 * Light markdown for task descriptions (ux-spec T9, data-model "description is light markdown").
 * Supported: `# heading`, `- ` / `* ` bullets, `1. ` numbered items, `**bold**`, `_italic_` /
 * `*italic*`, and links detected in plain text. Everything else is plain text.
 */

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'link'; text: string; url: string };

export type Block =
  | { kind: 'heading'; inlines: Inline[] }
  | { kind: 'bullet'; inlines: Inline[] }
  | { kind: 'numbered'; number: number; inlines: Inline[] }
  | { kind: 'paragraph'; inlines: Inline[] }
  | { kind: 'blank' };

const LINK_RE = /\b(?:https?:\/\/|www\.)[^\s<>()]+[^\s<>().,;:!?'"]/gi;

function linkify(text: string, out: Inline[]) {
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    const index = m.index ?? 0;
    if (index > last) out.push({ kind: 'text', text: text.slice(last, index) });
    const raw = m[0];
    out.push({ kind: 'link', text: raw, url: raw.startsWith('www.') ? `https://${raw}` : raw });
    last = index + raw.length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
}

const INLINE_RE = /\*\*(.+?)\*\*|_(.+?)_|\*(.+?)\*/g;

/** Splits a line into bold, italic, link and text runs. */
export function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of line.matchAll(INLINE_RE)) {
    const index = m.index ?? 0;
    if (index > last) linkify(line.slice(last, index), out);
    if (m[1] !== undefined) out.push({ kind: 'bold', text: m[1] });
    else out.push({ kind: 'italic', text: (m[2] ?? m[3]) as string });
    last = index + m[0].length;
  }
  if (last < line.length) linkify(line.slice(last), out);
  return out;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  for (const line of lines) {
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      if (blocks.length > 0 && blocks[blocks.length - 1]?.kind !== 'blank')
        blocks.push({ kind: 'blank' });
    } else if ((m = line.match(/^#{1,6}\s+(.*)$/))) {
      blocks.push({ kind: 'heading', inlines: parseInline(m[1] as string) });
    } else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
      blocks.push({ kind: 'bullet', inlines: parseInline(m[1] as string) });
    } else if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
      blocks.push({ kind: 'numbered', number: Number(m[1]), inlines: parseInline(m[2] as string) });
    } else {
      blocks.push({ kind: 'paragraph', inlines: parseInline(line) });
    }
  }
  while (blocks[blocks.length - 1]?.kind === 'blank') blocks.pop();
  return blocks;
}

/** Plain text of a description (screen readers, search). */
export function markdownToPlain(source: string): string {
  return parseMarkdown(source)
    .map((b) => {
      if (b.kind === 'blank') return '';
      const text = b.inlines.map((i) => i.text).join('');
      if (b.kind === 'bullet') return `• ${text}`;
      if (b.kind === 'numbered') return `${b.number}. ${text}`;
      return text;
    })
    .join('\n');
}

// ---------- editor toolbar transforms ----------

export type Selection = { start: number; end: number };
export type EditResult = { text: string; selection: Selection };
export type Format = 'bold' | 'italic' | 'bulleted' | 'numbered' | 'heading';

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

const PREFIX: Record<'bulleted' | 'numbered' | 'heading', RegExp> = {
  bulleted: /^\s*[-*•]\s+/,
  numbered: /^\s*\d+[.)]\s+/,
  heading: /^#{1,6}\s+/,
};

/** Toggles a line prefix on every line touched by the selection. */
function prefixLines(
  text: string,
  sel: Selection,
  format: 'bulleted' | 'numbered' | 'heading',
): EditResult {
  const lineStart = text.lastIndexOf('\n', Math.max(0, sel.start - 1)) + 1;
  const nextBreak = text.indexOf('\n', sel.end);
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const allHave = lines.every((l) => PREFIX[format].test(l));
  let n = 0;
  const changed = lines.map((line) => {
    const stripped = line
      .replace(PREFIX.bulleted, '')
      .replace(PREFIX.numbered, '')
      .replace(PREFIX.heading, '');
    if (allHave) return stripped;
    n += 1;
    if (format === 'bulleted') return `- ${stripped}`;
    if (format === 'numbered') return `${n}. ${stripped}`;
    return `# ${stripped}`;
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
