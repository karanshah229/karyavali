import { requireOptionalNativeModule } from 'expo';
import { Linking, Platform } from 'react-native';

/**
 * JS side of the local native module `modules/karyavali-notify` (Android notification channels,
 * the app's system notification settings, the iOS app badge). React Native Firebase messaging has
 * no API for these. The module is optional: until a native rebuild includes it (and in tests),
 * every call is a safe no-op or falls back to the app's settings page.
 */
export type ChannelSpec = { id: string; name: string; description?: string; importance?: number };

type NativeNotify = {
  createChannels(channels: ChannelSpec[]): void;
  openNotificationSettings(): void;
  setBadgeCount(count: number): void;
  /** Android: SIM country, else network country, ISO 3166-1 alpha-2; null when unknown. */
  simCountryIso?(): string | null;
};

let cached: NativeNotify | null | undefined;
function native(): NativeNotify | null {
  if (cached === undefined) {
    try {
      cached = requireOptionalNativeModule<NativeNotify>('KaryavaliNotify');
    } catch {
      cached = null;
    }
  }
  return cached;
}

export function createChannels(channels: ChannelSpec[]): void {
  if (Platform.OS !== 'android') return;
  try {
    native()?.createChannels(channels);
  } catch {
    // Older build without the module: FCM falls back to its default channel.
  }
}

/** P7 "More settings" (Android): the system notification settings for Karyavali. */
export function openNotificationSettings(): void {
  const mod = native();
  if (mod) {
    try {
      mod.openNotificationSettings();
      return;
    } catch {
      // fall through
    }
  }
  void Linking.openSettings();
}

/**
 * Coarse country of the phone from the SIM (or the mobile network), read without any runtime
 * permission (TelephonyManager, no READ_PHONE_STATE). Android only; null on iOS, without a SIM,
 * or on a build without the function. Used as a "Suggested" country in O3 (owner decision D1).
 */
export function simCountryIso(): string | null {
  if (Platform.OS !== 'android') return null;
  try {
    const iso = native()?.simCountryIso?.() ?? null;
    return typeof iso === 'string' && /^[A-Za-z]{2}$/.test(iso) ? iso.toUpperCase() : null;
  } catch {
    return null;
  }
}

/** iOS app icon badge = unread Inbox rows (12.2). Android: the launcher shows a dot by itself. */
export function setAppBadge(count: number): void {
  // Browsers show it on the installed app's icon.
  if (Platform.OS === 'web') {
    const nav = navigator as Navigator & { setAppBadge?(n: number): Promise<void> };
    void nav.setAppBadge?.(count).catch(() => undefined);
    return;
  }
  if (Platform.OS !== 'ios') return;
  try {
    native()?.setBadgeCount(count);
  } catch {
    // ignore
  }
}
