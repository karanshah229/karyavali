import { Linking, Platform } from 'react-native';

import { WEB_ORIGIN } from '@/lib/env';

/**
 * Cold-start deep link (e.g. `karyavali:///profile/appearance` with the app killed). The root
 * layout shows the splash / session screen until the session resolves, so the router's own URL is
 * lost by the time the signed-in shell mounts. The link is captured at launch and the shell entry
 * (useTabMemory) opens it instead of the last tab, once, and only when the session resolved
 * straight to signed in: a signed-out launch still goes to Welcome and the link is dropped (after
 * sign-in or sign-up the shell opens as usual).
 */

const APP_SCHEME = 'karyavali';
/** Auth screens: never a target once signed in. */
const AUTH_PATHS = new Set(['/welcome', '/phone', '/code', '/create-profile']);

/**
 * App path of a deep link URL: `karyavali:///profile/appearance` and
 * `karyavali://profile/appearance` -> `/profile/appearance` (query kept, fragment dropped). null for
 * other schemes (dev-client and Expo URLs), the home URL and auth screens.
 */
export function entryPathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const web = trimmed.startsWith(`${WEB_ORIGIN}/`) ? trimmed.slice(WEB_ORIGIN.length) : null;
  const match = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(trimmed);
  if (web === null && (!match || match[1]?.toLowerCase() !== APP_SCHEME)) return null;
  const [rest] = splitOnce(web ?? match?.[2] ?? '', '#');
  const [rawPath, query] = splitOnce(rest, '?');
  const path = `/${rawPath.replace(/^\/+/, '').replace(/\/+$/, '')}`;
  if (path === '/' || AUTH_PATHS.has(path)) return null;
  return query ? `${path}?${query}` : path;
}

/** Path part of a target (`/project/p1?x=1` -> `/project/p1`), to compare with usePathname(). */
export function pathOnly(target: string): string {
  return splitOnce(target, '?')[0];
}

function splitOnce(value: string, sep: string): [string, string] {
  const i = value.indexOf(sep);
  return i < 0 ? [value, ''] : [value.slice(0, i), value.slice(i + 1)];
}

let pending: Promise<string | null> | null = null;
let dropped = false;

/** Web: the address the page was opened or reloaded on, as an app link. */
function launchUrl(): Promise<string | null | undefined> {
  if (Platform.OS !== 'web') return Linking.getInitialURL();
  const { pathname, search } = window.location;
  return Promise.resolve(`${APP_SCHEME}://${pathname}${search}`);
}

/** Reads the launch URL once (root layout mount). */
export function captureEntryLink(
  getInitialURL: () => Promise<string | null | undefined> = launchUrl,
): void {
  if (pending) return;
  pending = getInitialURL()
    .then((url) => entryPathFromUrl(url))
    .catch(() => null);
}

/** The session resolved to signed out (or a new profile): the launch link must not survive. */
export function dropEntryLink(): void {
  dropped = true;
}

/** The launch link for the shell entry, once; null when none, dropped or already taken. */
export async function takeEntryLink(): Promise<string | null> {
  if (!pending || dropped) return null;
  const link = await pending;
  pending = Promise.resolve(null);
  return dropped ? null : link;
}

/** Tests only. */
export function resetEntryLinkForTests(): void {
  pending = null;
  dropped = false;
}
