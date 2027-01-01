/**
 * Breaks the words of a Text mark into lines (KD-87). The widths are estimates for a bold system
 * font, the same everywhere, so the preview and the file break at the same words. Pure.
 */
export const MAX_TEXT = 200;
/** From one line to the next, as a part of the letter size. */
export const LINE_HEIGHT = 1.25;

/** Accents, vowel signs and joiners: no width of their own, and never the start of a line. */
function joins(code: number): boolean {
  return (
    (code >= 0x300 && code <= 0x36f) ||
    (code >= 0x900 && code <= 0x903) ||
    (code >= 0x93a && code <= 0x94f && code !== 0x93d) ||
    code === 0x200d ||
    (code >= 0xfe00 && code <= 0xfe0f) ||
    (code >= 0x1f3fb && code <= 0x1f3ff)
  );
}

function widthOf(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (joins(code)) return 0;
  if (char === ' ') return 0.28;
  if ("iljtfrI.,:;'|!()[]-".includes(char)) return 0.38;
  if ('mwMW@%'.includes(char)) return 0.92;
  if (code >= 0x1100 && !(code >= 0x1e00 && code <= 0x20ff)) return 1.1;
  return char !== char.toLowerCase() ? 0.72 : 0.6;
}

/** In letter sizes. */
export const textWidth = (line: string): number =>
  Array.from(line).reduce((sum, char) => sum + widthOf(char), 0);

/** Letters with everything that belongs to them, so that none is cut in two. */
function letters(word: string): string[] {
  const out: string[] = [];
  let glue = false;
  for (const char of Array.from(word)) {
    const code = char.codePointAt(0) ?? 0;
    if (out.length > 0 && (glue || joins(code))) out[out.length - 1] += char;
    else out.push(char);
    // After a joiner or a Hindi virama the next letter belongs to this one.
    glue = code === 0x200d || code === 0x94d;
  }
  return out;
}

/** Lines at most `room` letter sizes wide; a word that is longer alone is cut. */
export function wrapText(text: string, room: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (textWidth(longer) <= room) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const letter of letters(word)) {
        if (line && textWidth(line + letter) > room) {
          lines.push(line);
          line = '';
        }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** At most 200 letters, without empty lines around them; '' when nothing is left. */
export const tidyText = (text: string): string =>
  Array.from(text.trim()).slice(0, MAX_TEXT).join('').trim();
