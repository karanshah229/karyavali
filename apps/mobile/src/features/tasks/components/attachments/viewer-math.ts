/** Pure gesture and paging maths for T14 (worklet-safe: no closures over React state). */

import { isImageMime } from '@karyavali/shared';

import { formatDate } from '@/i18n';

export const MAX_ZOOM = 4;
/** While pinching the image may overshoot a little and springs back on release. */
const OVERSHOOT = 1.15;

/** Scale limits: 1..4 at rest; slight overshoot while the fingers are down. */
export function clampScale(scale: number, live: boolean): number {
  'worklet';
  const min = live ? 1 / OVERSHOOT : 1;
  const max = live ? MAX_ZOOM * OVERSHOOT : MAX_ZOOM;
  if (!Number.isFinite(scale)) return 1;
  return Math.min(max, Math.max(min, scale));
}

/** Swipe down closes: far enough, or a quick flick down. */
export function shouldClose(translationY: number, velocityY: number): boolean {
  'worklet';
  return translationY > 140 || (translationY > 40 && velocityY > 900);
}

/** -1 previous, 1 next, 0 none (mostly horizontal, far or fast enough). */
export function swipeDirection(
  translationX: number,
  velocityX: number,
  translationY: number,
): -1 | 0 | 1 {
  'worklet';
  if (Math.abs(translationX) < Math.abs(translationY)) return 0;
  if (translationX < -80 || velocityX < -700) return 1;
  if (translationX > 80 || velocityX > 700) return -1;
  return 0;
}

/** Index after moving by delta, clamped (no wrap-around). */
export function nextIndex(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, index + delta));
}

/** Whether paging by delta moves anywhere: false at the ends, so that arrow is disabled (KD-33). */
export function canPage(index: number, delta: number, count: number): boolean {
  return nextIndex(index, delta, count) !== index;
}

/**
 * How T14 shows an attachment (KD-33): a photo with a thumbnail full size (same test as the grid
 * tile), a PDF in the browser's PDF view (web; elsewhere a file card), anything else (documents,
 * images without a thumbnail) as a file card.
 */
export function slideKind(a: { mime: string; thumbPath: string | null }): 'image' | 'pdf' | 'file' {
  if (isImageMime(a.mime) && a.thumbPath) return 'image';
  return a.mime === 'application/pdf' ? 'pdf' : 'file';
}

/**
 * The slide to show: where the open attachment is now, or, when it was deleted while open, the
 * same position (the next one), clamped to the last. -1 when nothing is left (the viewer closes).
 */
export function slideIndex(ids: readonly string[], pos: { id: string; index: number }): number {
  if (ids.length === 0) return -1;
  const found = ids.indexOf(pos.id);
  return found >= 0 ? found : Math.min(Math.max(0, pos.index), ids.length - 1);
}

type Size = { width: number; height: number };

/**
 * The size a photo has on screen, "fit to screen", known before any of it has loaded (KD-55): the
 * thumbnail and the full photo both fill this box, so nothing moves when one replaces the other.
 * Null for attachments stored without a pixel size (GIFs added as files).
 */
export function fittedSize(
  photo: { width: number | null; height: number | null },
  screen: Size,
): Size | null {
  if (!photo.width || !photo.height) return null;
  const scale = Math.min(screen.width / photo.width, screen.height / photo.height);
  return { width: photo.width * scale, height: photo.height * scale };
}

/** The slides next to the one on screen, the next one first: people mostly page forward. */
export function neighbours<T>(items: readonly T[], index: number): T[] {
  return [items[index + 1], items[index - 1]].filter((i): i is T => i !== undefined);
}

/** "3 Dec" (year when not this year). */
export function viewerCaptionDate(ms: number | null, nowMs: number = Date.now()): string {
  if (ms == null) return '';
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(nowMs).getFullYear();
  return formatDate(d, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
