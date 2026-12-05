/**
 * CSV reading and writing for import and export (M4, J6/J7; ux-spec 12B.11,
 * 12B.13, 12B.14, E77, E79, A94). Pure TypeScript (no TextDecoder needed, so
 * it runs the same on Hermes and Node).
 *
 * Reading: `decodeImportBytes` accepts UTF-8 with or without a byte-order
 * mark and UTF-16 (LE/BE, Excel "Unicode text"); anything else fails with
 * the step 1 "save it again as CSV (UTF-8)" error. `parseCsv` handles comma,
 * semicolon or tab, quoted fields with doubled quotes and line breaks.
 *
 * Writing: `toCsv` writes UTF-8 with a BOM (Excel reads Indian scripts) and
 * CRLF rows; `guardCell` puts a leading apostrophe on text that starts with
 * `=`, `+`, `-` or `@` (formula-injection guard); `unguardCell` removes it
 * again when P13 reads a Karyavali CSV.
 */

export type DecodeError = 'empty' | 'encoding';

/** Decode an import file's bytes to text (BOM stripped). */
export function decodeImportBytes(
  bytes: Uint8Array,
): { text: string; encoding: string } | { error: DecodeError } {
  if (bytes.length === 0) return { error: 'empty' };
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const text = decodeUtf8(bytes, 3);
    return text === null ? { error: 'encoding' } : { text, encoding: 'utf-8-bom' };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return { text: decodeUtf16(bytes, 2, true), encoding: 'utf-16le' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return { text: decodeUtf16(bytes, 2, false), encoding: 'utf-16be' };
  // UTF-16 without a BOM: many zero bytes in alternate positions.
  if (bytes.length >= 4) {
    let evenZero = 0;
    let oddZero = 0;
    const n = Math.min(bytes.length, 2000);
    for (let i = 0; i + 1 < n; i += 2) {
      if (bytes[i] === 0) evenZero++;
      if (bytes[i + 1] === 0) oddZero++;
    }
    const pairs = Math.floor(n / 2);
    if (oddZero > pairs * 0.3 && evenZero < pairs * 0.05)
      return { text: decodeUtf16(bytes, 0, true), encoding: 'utf-16le' };
    if (evenZero > pairs * 0.3 && oddZero < pairs * 0.05)
      return { text: decodeUtf16(bytes, 0, false), encoding: 'utf-16be' };
  }
  const text = decodeUtf8(bytes, 0);
  return text === null ? { error: 'encoding' } : { text, encoding: 'utf-8' };
}

/** Strict UTF-8 decode; null on any invalid sequence (e.g. a Windows-1252 file). */
export function decodeUtf8(bytes: Uint8Array, start = 0): string | null {
  const out: string[] = [];
  let chunk: number[] = [];
  const flush = () => {
    if (chunk.length) {
      out.push(String.fromCharCode(...chunk));
      chunk = [];
    }
  };
  let i = start;
  while (i < bytes.length) {
    const b = bytes[i] as number;
    let cp: number;
    let need: number;
    if (b < 0x80) {
      cp = b;
      need = 0;
    } else if (b >= 0xc2 && b <= 0xdf) {
      cp = b & 0x1f;
      need = 1;
    } else if (b >= 0xe0 && b <= 0xef) {
      cp = b & 0x0f;
      need = 2;
    } else if (b >= 0xf0 && b <= 0xf4) {
      cp = b & 0x07;
      need = 3;
    } else return null;
    for (let k = 1; k <= need; k++) {
      const c = bytes[i + k];
      if (c === undefined || (c & 0xc0) !== 0x80) return null;
      cp = (cp << 6) | (c & 0x3f);
    }
    if ((need === 2 && cp < 0x800) || (need === 3 && (cp < 0x10000 || cp > 0x10ffff))) return null;
    if (cp >= 0xd800 && cp <= 0xdfff) return null;
    if (cp > 0xffff) {
      const v = cp - 0x10000;
      chunk.push(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
    } else chunk.push(cp);
    if (chunk.length > 8000) flush();
    i += need + 1;
  }
  flush();
  return out.join('');
}

function decodeUtf16(bytes: Uint8Array, start: number, littleEndian: boolean): string {
  const out: string[] = [];
  let chunk: number[] = [];
  for (let i = start; i + 1 < bytes.length; i += 2) {
    const a = bytes[i] as number;
    const b = bytes[i + 1] as number;
    chunk.push(littleEndian ? a | (b << 8) : (a << 8) | b);
    if (chunk.length > 8000) {
      out.push(String.fromCharCode(...chunk));
      chunk = [];
    }
  }
  if (chunk.length) out.push(String.fromCharCode(...chunk));
  return out.join('');
}

/** UTF-8 bytes of a string (for size checks and uploads). */
export function encodeUtf8(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const lo = text.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000)
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
  }
  return Uint8Array.from(out);
}

/** The delimiter of a CSV: comma, semicolon or tab, whichever splits the header row most. */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const firstLine = (() => {
    let inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') inQ = !inQ;
      else if (!inQ && (c === '\n' || c === '\r')) return text.slice(0, i);
    }
    return text;
  })();
  const count = (d: string) => {
    let n = 0;
    let inQ = false;
    for (const c of firstLine) {
      if (c === '"') inQ = !inQ;
      else if (!inQ && c === d) n++;
    }
    return n;
  };
  const c = count(',');
  const s = count(';');
  const t = count('\t');
  if (t > c && t > s) return '\t';
  return s > c ? ';' : ',';
}

export interface CsvParseResult {
  /** Rows as cells; row 0 is the header. Blank lines are left out. */
  rows: string[][];
  /** 1-based file line numbers where a row starts (same index as `rows`). */
  lines: number[];
  /** Row indexes (into `rows`) whose quotes didn't close properly. */
  badRows: number[];
  delimiter: ',' | ';' | '\t';
}

/**
 * Parse CSV text (RFC 4180 plus common spreadsheet habits): quoted cells may
 * hold the delimiter, doubled quotes and line breaks; CRLF, LF or CR rows.
 */
export function parseCsv(text: string, delimiter?: ',' | ';' | '\t'): CsvParseResult {
  const d = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  const lines: number[] = [];
  const badRows: number[] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let quotedCell = false;
  let bad = false;
  let line = 1;
  let rowLine = 1;
  const endCell = () => {
    row.push(quotedCell ? cell : cell.trim());
    cell = '';
    quotedCell = false;
  };
  const endRow = () => {
    endCell();
    if (row.length > 1 || (row[0] ?? '') !== '') {
      if (bad) badRows.push(rows.length);
      rows.push(row);
      lines.push(rowLine);
    }
    row = [];
    bad = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else {
        if (c === '\n') line++;
        cell += c;
      }
      continue;
    }
    if (c === '"') {
      if (cell.trim() === '' && !quotedCell) {
        cell = '';
        inQuotes = true;
        quotedCell = true;
      } else {
        // A stray quote inside an unquoted cell: keep it, flag the row.
        cell += c;
        bad = true;
      }
    } else if (c === d) endCell();
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
    } else {
      if (quotedCell) bad = true;
      cell += c;
    }
  }
  if (inQuotes) bad = true;
  if (cell !== '' || row.length > 0 || quotedCell) endRow();
  return { rows, lines, badRows, delimiter: d };
}

const FORMULA_START = /^[=+\-@]/;

/** Formula-injection guard (E79): a leading apostrophe on text starting with = + - or @. */
export function guardCell(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** Remove the export guard when reading a Karyavali CSV back (P13). */
export function unguardCell(value: string): string {
  return value.length > 1 && value[0] === "'" && FORMULA_START.test(value.slice(1))
    ? value.slice(1)
    : value;
}

function quote(value: string, delimiter: string): string {
  return /[",\r\n;]/.test(value) || value.includes(delimiter) || /^\s|\s$/.test(value)
    ? `"${value.replace(/"/g, '""')}"`
    : value;
}

/**
 * Write rows as CSV text: CRLF rows, cells quoted when needed, UTF-8 BOM in
 * front. Text cells (`guarded` true, the default) get the formula guard;
 * pass `{ value, guard: false }` for numbers and dates.
 */
export function toCsv(
  rows: readonly (readonly (
    string | number | boolean | null | undefined | { value: string; guard: false }
  )[])[],
  opts: { bom?: boolean; delimiter?: ',' | ';' } = {},
): string {
  const d = opts.delimiter ?? ',';
  const body = rows
    .map((r) =>
      r
        .map((v) => {
          if (v === null || v === undefined) return '';
          if (typeof v === 'object') return quote(v.value, d);
          if (typeof v === 'number' || typeof v === 'boolean') return quote(String(v), d);
          return quote(guardCell(v), d);
        })
        .join(d),
    )
    .join('\r\n');
  return (opts.bom === false ? '' : '﻿') + body + '\r\n';
}
