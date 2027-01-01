/**
 * What a picture file says about itself, and the same file without its hidden data (KD-87): camera,
 * time, comments and above all the place it was taken. Works on bytes only, so the picture stays
 * exactly the same. Pure: no native modules.
 */
export type ImageKind = 'jpeg' | 'png' | 'gif' | 'webp' | 'heic';

export type ImageInfo = {
  kind: ImageKind;
  /** As stored in the file, before any turn asked for by `orientation`. */
  width: number | null;
  height: number | null;
  /** The camera's "turn me" flag (1 = upright). Lost with the hidden data, so it matters. */
  orientation: number;
};

const ascii = (b: Uint8Array, at: number, length: number): string => {
  let out = '';
  for (let i = at; i < at + length && i < b.length; i += 1) out += String.fromCharCode(b[i]!);
  return out;
};
const u16 = (b: Uint8Array, at: number, little = false): number =>
  little ? (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) : ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const u32 = (b: Uint8Array, at: number, little = false): number =>
  little ? u16(b, at, true) + u16(b, at + 2, true) * 65536 : u16(b, at) * 65536 + u16(b, at + 2);

/** The kind of picture by its first bytes: names and types from pickers can be wrong or missing. */
export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png';
  if (ascii(b, 0, 4) === 'GIF8') return 'gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 4, 4) === 'ftyp' && /^(hei[cxms]|hev[cx]|mif1|msf1|avif|avis)$/.test(ascii(b, 8, 4)))
    return 'heic';
  return null;
}

/** Orientation in a TIFF block (the content of EXIF); 1 when there is none. */
function tiffOrientation(b: Uint8Array, start: number, end: number): number {
  const little = ascii(b, start, 2) === 'II';
  if (!little && ascii(b, start, 2) !== 'MM') return 1;
  const dir = start + u32(b, start + 4, little);
  if (dir + 2 > end) return 1;
  const count = u16(b, dir, little);
  for (let i = 0; i < count; i += 1) {
    const at = dir + 2 + i * 12;
    if (at + 12 > end) break;
    if (u16(b, at, little) === 0x0112) {
      const value = u16(b, at + 8, little);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

const isFrameHeader = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

/** Reads the start of a file (the first 256 KB are plenty). Null: not a picture we know. */
export function inspectImage(b: Uint8Array): ImageInfo | null {
  const kind = sniffImage(b);
  if (!kind) return null;
  const info: ImageInfo = { kind, width: null, height: null, orientation: 1 };
  if (kind === 'png' && ascii(b, 12, 4) === 'IHDR')
    return { ...info, width: u32(b, 16), height: u32(b, 20) };
  if (kind === 'gif') return { ...info, width: u16(b, 6, true), height: u16(b, 8, true) };
  if (kind !== 'jpeg') return info;
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break;
    const length = u16(b, at + 2);
    if (marker === 0xe1 && ascii(b, at + 4, 4) === 'Exif')
      info.orientation = tiffOrientation(b, at + 10, Math.min(b.length, at + 2 + length));
    if (isFrameHeader(marker)) {
      info.height = u16(b, at + 5);
      info.width = u16(b, at + 7);
      break;
    }
    at += 2 + length;
  }
  return info;
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** What a JPEG needs to be shown right: size and density, the colour profile, Adobe's colour flag. */
function keepsSegment(b: Uint8Array, at: number, marker: number): boolean {
  if (marker === 0xe0) return ascii(b, at + 4, 4) === 'JFIF';
  if (marker === 0xe2) return ascii(b, at + 4, 11) === 'ICC_PROFILE';
  if (marker === 0xee) return ascii(b, at + 4, 5) === 'Adobe';
  // Every other application block, and comments.
  return !(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe;
}

/** Null when the file is not as expected: then it must be saved again instead. */
function stripJpeg(b: Uint8Array): Uint8Array | null {
  const parts = [b.subarray(0, 2)];
  let at = 2;
  while (at + 1 < b.length) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) {
      // The end. Phones hang a second picture or a short video behind it: left out.
      parts.push(b.subarray(at, at + 2));
      return join(parts);
    }
    const end = at + 2 + u16(b, at + 2);
    if (end <= at + 3 || end > b.length) return null;
    if (keepsSegment(b, at, marker)) parts.push(b.subarray(at, end));
    at = end;
    if (marker !== 0xda) continue;
    // Picture data runs to the next marker that is not part of it (FF 00, restart marks).
    let next = at;
    for (;;) {
      next = b.indexOf(0xff, next);
      if (next < 0 || next + 1 >= b.length) return null;
      const m = b[next + 1]!;
      if (m !== 0x00 && !(m >= 0xd0 && m <= 0xd7)) break;
      next += 2;
    }
    parts.push(b.subarray(at, next));
    at = next;
  }
  return null;
}

const PNG_KEEP = /^(IHDR|PLTE|IDAT|IEND|tRNS|gAMA|cHRM|sRGB|iCCP|cICP|sBIT|pHYs|acTL|fcTL|fdAT)$/;

function stripPng(b: Uint8Array): Uint8Array | null {
  const parts = [b.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= b.length) {
    const type = ascii(b, at + 4, 4);
    const end = at + 12 + u32(b, at);
    if (end > b.length) return null;
    // Its EXIF may say "turn me", which would be lost.
    if (type === 'eXIf') return null;
    if (PNG_KEEP.test(type)) parts.push(b.subarray(at, end));
    if (type === 'IEND') return join(parts);
    at = end;
  }
  return null;
}

/** Keeps the frames and the "repeat" setting; drops comments, XMP and other notes. */
function stripGif(b: Uint8Array): Uint8Array | null {
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  const pastBlocks = (from: number) => {
    let at = from;
    while (at < b.length && b[at] !== 0) at += b[at]! + 1;
    return at + 1;
  };
  let at = 13 + table(b[10] ?? 0);
  const parts = [b.subarray(0, at)];
  let frames = 0;
  while (at < b.length) {
    const start = at;
    if (b[at] === 0x2c) {
      at = pastBlocks(at + 10 + table(b[at + 9] ?? 0) + 1);
      if (at > b.length) break;
      parts.push(b.subarray(start, at));
      frames += 1;
    } else if (b[at] === 0x21) {
      const label = b[at + 1];
      at = pastBlocks(at + 2);
      if (at > b.length) break;
      const loop = label === 0xff && /^(NETSCAPE|ANIMEXTS)/.test(ascii(b, start + 3, 8));
      if (label === 0xf9 || label === 0x01 || loop) parts.push(b.subarray(start, at));
    } else break;
  }
  // Cut off or damaged further on: the frames so far still play.
  return frames > 0 ? join([...parts, new Uint8Array([0x3b])]) : null;
}

/**
 * The same picture without hidden data, or null when that can't be done safely (then the picture
 * is saved again, which drops it too).
 */
export function withoutHiddenData(b: Uint8Array): Uint8Array | null {
  const kind = sniffImage(b);
  if (kind === 'jpeg') return stripJpeg(b);
  if (kind === 'png') return stripPng(b);
  if (kind === 'gif') return stripGif(b);
  return null;
}

/** Does this small WebP, written to find out, have see-through parts? If unsure: yes. */
export function webpHasAlpha(b: Uint8Array): boolean {
  if (sniffImage(b) !== 'webp') return true;
  const type = ascii(b, 12, 4);
  if (type === 'VP8 ') return false;
  if (type === 'VP8X') return ((b[20] ?? 0xff) & 0x10) !== 0;
  return true;
}
