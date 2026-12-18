/**
 * What a paste into the notes does (KD-8). Pure, so it is unit-tested; the browser and phone
 * glue lives in components/notes-input(.web).ts.
 */

export type PasteKind = 'files' | 'markdown' | 'default';

/**
 * Files on the clipboard become attachments only when there is no text with them: Word, Excel and
 * some web pages put a picture of the copied text next to the text itself, and that should paste
 * as text. Formatted HTML becomes markdown; anything else is the browser's own plain-text paste.
 */
export function pasteKind(input: {
  files: number;
  plain: string;
  markdown: string | null;
}): PasteKind {
  if (input.files > 0 && !input.plain.trim()) return 'files';
  if (input.markdown != null) return 'markdown';
  return 'default';
}

const GENERIC = /^(image|blob|clipboard|pasted image|untitled)?(\.\w+)?$/i;
const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Screenshots arrive as "image.png" (or with no name): they get a dated name, so several pasted
 * images can be told apart in Attachments, e.g. "image-20261218-153045.png", "image-…-2.png".
 */
export function pastedFileName(name: string, mime: string, at: Date, index = 0): string {
  const trimmed = name.trim();
  if (trimmed && !GENERIC.test(trimmed)) return trimmed;
  const ext = EXT[mime.toLowerCase()] ?? /\.(\w+)$/.exec(trimmed)?.[1] ?? 'png';
  const stamp =
    `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-` +
    `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return `image-${stamp}${index > 0 ? `-${index + 1}` : ''}.${ext}`;
}

/** Room left for pasted text: the limit minus what stays after the selection is replaced. */
export function roomFor(textLength: number, selected: number, max: number): number {
  return Math.max(0, max - (textLength - selected));
}

const BLOCK_START = /^(#{1,6}\s|\s*[-*+]\s|\s*\d+[.)]\s|>|```|\||---)/;

/**
 * Pasted markdown that starts with a heading, list, quote, code or table starts on its own line,
 * and pasted lines don't run into the text after the cursor.
 */
export function fitPaste(markdown: string, before: string, after: string): string {
  let out = markdown;
  if (before && !before.endsWith('\n') && BLOCK_START.test(out)) out = `\n${out}`;
  if (after && !after.startsWith('\n') && (out.includes('\n') || BLOCK_START.test(markdown)))
    out = `${out}\n`;
  return out;
}
