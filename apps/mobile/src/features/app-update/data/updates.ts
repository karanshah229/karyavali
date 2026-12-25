import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import { criticalNumber, isCriticalFor, manifestCriticalNumber } from '../domain/update-prompt';

/** Over-the-air updates exist in Android builds only (not on the web or in development). */
export function updatesSupported(): boolean {
  return Platform.OS === 'android' && !__DEV__ && Updates.isEnabled;
}

/** The running app's number: `expoConfig` is the running update's config, or the build's own. */
function runningNumber(): number {
  return criticalNumber(Constants.expoConfig?.extra);
}

/**
 * Looks for an update that is critical for the running app and downloads it. True once it is fully
 * on the phone (`fetchUpdateAsync` resolves only then; at once when the start-up check already got
 * it), so restarting is quick and works offline. Other updates are left to that start-up check, as
 * before. Rejects when the check or the download fails.
 */
export async function downloadCriticalUpdate(): Promise<boolean> {
  const found = await Updates.checkForUpdateAsync();
  if (!found.isAvailable) return false;
  if (!isCriticalFor(runningNumber(), manifestCriticalNumber(found.manifest))) return false;
  const got = await Updates.fetchUpdateAsync();
  // A newer update may have been published in between: the downloaded one decides.
  return got.isNew && isCriticalFor(runningNumber(), manifestCriticalNumber(got.manifest));
}

/** Restarts the app on the newest downloaded update. */
export function restartOnUpdate(): Promise<void> {
  return Updates.reloadAsync();
}
