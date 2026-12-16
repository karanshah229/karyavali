import type { PushPermission } from '../domain/push-logic';

/**
 * Push on web: not offered in this version (.ai/engineering/web.md). The Inbox and its badge are
 * live while the app is open. `granted` keeps the priming card and the "Notifications are off" row
 * away: there is nothing to turn on in the browser, and the settings on this page still apply to
 * the person's phones. The stored permission is left alone.
 */
export async function readPermission(): Promise<PushPermission> {
  return 'granted';
}

export async function askPermission(): Promise<PushPermission> {
  return 'granted';
}

export async function registerDevice(_pid: string): Promise<void> {}

export async function unregisterDevice(): Promise<void> {}

export function openFromPush(_message: unknown): void {}

export function setBackgroundHandler(): void {}

export function startPush(_pid: string): () => void {
  return () => undefined;
}
