/**
 * Pure attachment logic (ux-spec 12.4.5, 12.4.7, 12.9): what to do with a picked file, how the
 * grid lays out, and which state a tile shows. No native modules here: unit-tested.
 */
import {
  ATTACHMENT_MAX_BYTES,
  IMAGE_MAX_EDGE,
  MAX_COMMENT_ATTACHMENTS,
  THUMB_MAX_EDGE,
  attachmentRejection,
  isImageMime,
  isVideoMime,
} from '@karyavali/shared';

import type { OutboxEntryState as OutboxState } from '@/data/attachment-outbox';
import { fmt } from '@/i18n';

import { AS } from '../attachment-strings';

// ---------- picked files ----------

/** A file as a picker hands it over (image picker asset or document picker asset). */
export type PickedFile = {
  uri: string;
  name: string | null;
  mime: string | null;
  size: number | null;
  width?: number | null;
  height?: number | null;
  /** expo-image-picker asset type ('image' | 'video' | ...). */
  kind?: string | null;
};

export type Rejection = { name: string; reason: 'too_big' | 'video' | 'invalid' | 'failed' };

const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  '3gp': 'video/3gpp',
};

function extOf(name: string | null | undefined): string {
  const m = /\.([a-z0-9]+)$/i.exec(name ?? '');
  return m?.[1]?.toLowerCase() ?? '';
}

/** Best-known MIME type: the picker's, else from the extension, else a generic binary type. */
export function mimeOf(file: Pick<PickedFile, 'mime' | 'name' | 'uri' | 'kind'>): string {
  const given = file.mime?.toLowerCase().trim();
  if (given && given.includes('/')) return given;
  const ext = extOf(file.name) || extOf(file.uri.split('?')[0]);
  if (EXT_MIME[ext]) return EXT_MIME[ext];
  if (file.kind === 'video') return 'video/mp4';
  if (file.kind === 'image') return 'image/jpeg';
  return 'application/octet-stream';
}

/** A display name with no path separators; images get a default "photo.jpg"-style name. */
export function nameOf(file: Pick<PickedFile, 'name' | 'uri'>, mime: string, index = 0): string {
  const raw = (file.name ?? file.uri.split('/').pop() ?? '').split('?')[0] ?? '';
  const clean = raw.replace(/[/\\]/g, '_').trim().slice(-200);
  if (clean && clean.includes('.')) return clean;
  const base = isImageMime(mime) ? 'photo' : 'file';
  const ext =
    Object.entries(EXT_MIME).find(([, m]) => m === mime)?.[0] ??
    (isImageMime(mime) ? 'jpg' : 'bin');
  return `${clean || (index > 0 ? `${base}-${index + 1}` : base)}.${ext}`;
}

/** Videos are refused before any work; images are checked for size after compression. */
export function precheck(file: PickedFile, index = 0): Rejection | null {
  const mime = mimeOf(file);
  const name = nameOf(file, mime, index);
  if (file.kind === 'video' || isVideoMime(mime)) return { name, reason: 'video' };
  if (isImageMime(mime) && mime !== 'image/gif') return null;
  const why = attachmentRejection({ name, mime, size: file.size ?? 1 });
  if (why === 'too_big') return { name, reason: 'too_big' };
  if (why && why !== 'empty') return { name, reason: 'invalid' };
  return null;
}

/** Final check of a prepared file (real size after compression). */
export function finalCheck(file: { name: string; mime: string; size: number }): Rejection | null {
  const why = attachmentRejection(file);
  if (!why) return null;
  if (why === 'too_big') return { name: file.name, reason: 'too_big' };
  if (why === 'video') return { name: file.name, reason: 'video' };
  return { name: file.name, reason: 'invalid' };
}

// ---------- image compression plan ----------

export type ImagePlan = {
  /** Resize so the long edge is IMAGE_MAX_EDGE (null: already small enough, or size unknown). */
  resize: { width: number } | { height: number } | null;
  /** Re-encode format. Every image is re-encoded, which drops EXIF/GPS metadata. */
  format: 'jpeg' | 'png';
  /** Output MIME and the name with the matching extension (HEIC → photo.jpg). */
  mime: string;
  name: string;
  thumbResize: { width: number } | { height: number };
};

/** Re-encode plan (12.4.5): long edge 2048, JPEG 0.8, HEIC converted; PNG stays PNG. */
export function imagePlan(input: {
  name: string;
  width?: number | null;
  height?: number | null;
  mime: string;
}): ImagePlan {
  const w = input.width ?? 0;
  const h = input.height ?? 0;
  const landscape = w >= h;
  const long = Math.max(w, h);
  const resize =
    long > IMAGE_MAX_EDGE
      ? landscape
        ? { width: IMAGE_MAX_EDGE }
        : { height: IMAGE_MAX_EDGE }
      : null;
  const png = input.mime === 'image/png';
  const base = input.name.replace(/\.[a-z0-9]+$/i, '') || 'photo';
  return {
    resize,
    format: png ? 'png' : 'jpeg',
    mime: png ? 'image/png' : 'image/jpeg',
    name: `${base}.${png ? 'png' : 'jpg'}`,
    thumbResize: landscape ? { width: THUMB_MAX_EDGE } : { height: THUMB_MAX_EDGE },
  };
}

/** Pixel size after a resize, keeping the aspect ratio. */
export function resizedSize(
  w: number,
  h: number,
  resize: ImagePlan['resize'],
): { width: number; height: number } {
  if (!resize || !w || !h) return { width: w, height: h };
  if ('width' in resize) return { width: resize.width, height: Math.round((h * resize.width) / w) };
  return { width: Math.round((w * resize.height) / h), height: resize.height };
}

/** One line per refused file (shown under the grid / above the composer). */
export function rejectionLines(rejections: readonly Rejection[]): string[] {
  const lines: string[] = [];
  if (rejections.some((r) => r.reason === 'video')) lines.push(AS.errors.video);
  for (const r of rejections) {
    if (r.reason === 'too_big') lines.push(fmt(AS.errors.tooBig, { name: r.name }));
    else if (r.reason === 'invalid') lines.push(fmt(AS.errors.invalid, { name: r.name }));
    else if (r.reason === 'failed') lines.push(fmt(AS.errors.failed, { name: r.name }));
  }
  return lines;
}

/** How many more files the composer strip accepts (max 4 per comment). */
export function stripRoom(current: number): number {
  return Math.max(0, MAX_COMMENT_ATTACHMENTS - current);
}

// ---------- grid ----------

export const GRID_COLUMNS = 3;
export const GRID_FIRST = 6;

/** Visible tiles: the first 6 until "Show all ({n})" expands in place. */
export function gridSlice<T>(
  items: readonly T[],
  expanded: boolean,
): { visible: T[]; hiddenCount: number } {
  if (expanded || items.length <= GRID_FIRST) return { visible: [...items], hiddenCount: 0 };
  return { visible: items.slice(0, GRID_FIRST), hiddenCount: items.length - GRID_FIRST };
}

/** Tile edge for a 3-column grid with 8 pt gaps inside `width`. */
export function tileSize(width: number, gap = 8, columns = GRID_COLUMNS): number {
  return Math.max(0, Math.floor((width - gap * (columns - 1)) / columns));
}

/** "very-long-file-name.pdf" → "very-lo…name.pdf" (keeps the extension readable). */
export function middleTruncate(name: string, max = 28): string {
  if (name.length <= max) return name;
  const keep = max - 1;
  const tail = Math.ceil(keep / 2);
  return `${name.slice(0, keep - tail)}…${name.slice(name.length - tail)}`;
}

// ---------- upload states ----------

export type { OutboxState };

/** What a tile shows (12.4.5 "Upload states on a tile"). */
export type TileState =
  | { kind: 'ready' }
  | { kind: 'waiting' }
  | { kind: 'uploading'; progress: number }
  | { kind: 'failed' }
  /** Someone else's file that has not reached Storage yet (or a broken thumbnail). */
  | { kind: 'pending' };

export function tileState(input: {
  outbox: { state: OutboxState; progress: number } | null | undefined;
  online: boolean;
  /** The download URL failed (not uploaded yet by its uploader). */
  remoteMissing?: boolean;
}): TileState {
  const { outbox } = input;
  if (outbox) {
    if (outbox.state === 'failed') return { kind: 'failed' };
    if (outbox.state === 'uploading' && input.online)
      return { kind: 'uploading', progress: clamp01(outbox.progress) };
    return { kind: 'waiting' };
  }
  if (input.remoteMissing) return { kind: 'pending' };
  return { kind: 'ready' };
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

/** "Waiting to upload" under the grid when any of this task's files waits for a connection. */
export function anyWaiting(states: readonly TileState[]): boolean {
  return states.some((s) => s.kind === 'waiting');
}

export const MAX_FILE_BYTES = ATTACHMENT_MAX_BYTES;
