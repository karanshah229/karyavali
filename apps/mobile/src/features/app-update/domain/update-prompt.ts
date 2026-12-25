/**
 * "Update ready" (KD-67): when to look for a critical update, and when its sheet may show.
 * Pure rules; the store and the host apply them.
 */

/** At most one check (and download) in this time. */
export const CHECK_EVERY_MS = 15 * 60_000;
/** After "Later" the sheet stays away at least this long. */
export const LATER_MS = 60 * 60_000;

/** `extra.criticalUpdate` of an app config; 0 when missing (builds older than KD-67) or not valid. */
export function criticalNumber(extra: unknown): number {
  const value = (extra as { criticalUpdate?: unknown } | null | undefined)?.criticalUpdate;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

/**
 * The number of an update's manifest. EAS Update puts the whole app config in `extra.expoClient`,
 * so the app's own `extra` is `extra.expoClient.extra`.
 */
export function manifestCriticalNumber(manifest: unknown): number {
  const { extra } = (manifest ?? {}) as { extra?: { expoClient?: { extra?: unknown } } };
  return criticalNumber(extra?.expoClient?.extra);
}

/**
 * Higher than the running number, not "this update is critical": someone who missed a critical
 * update is still asked when a normal one follows it.
 */
export function isCriticalFor(running: number, downloaded: number): boolean {
  return downloaded > running;
}

/** `at` is null (never) or at least `ms` ago. A clock set back counts as long enough. */
function longAgo(at: number | null, ms: number, now: number): boolean {
  return at === null || now < at || now - at >= ms;
}

export function mayCheck(lastCheckAt: number | null, now: number): boolean {
  return longAgo(lastCheckAt, CHECK_EVERY_MS, now);
}

export function mayAskAgain(laterAt: number | null, now: number): boolean {
  return longAgo(laterAt, LATER_MS, now);
}

export type Activity = {
  /** The app is on screen. */
  appActive: boolean;
  /** A text box has the focus (its text may save only when it loses it), or the keyboard is up. */
  typing: boolean;
  /** A sheet, dialog, form or unsent picks are open, or a sheet is still closing. */
  inProgress: boolean;
  /** An attachment is uploading. */
  uploading: boolean;
};

/** True when the sheet covers nothing the person is in the middle of. */
export function mayInterrupt(a: Activity): boolean {
  return a.appActive && !a.typing && !a.inProgress && !a.uploading;
}
