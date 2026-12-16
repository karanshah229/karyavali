import { Linking } from 'react-native';

/** The phone's settings page for this app. */
export function openSystemSettings(): void {
  void Linking.openSettings();
}
