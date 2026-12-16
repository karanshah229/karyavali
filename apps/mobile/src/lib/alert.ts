import { Alert, type AlertButton } from 'react-native';

/** The system alert, above any open sheet. */
export function systemAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  Alert.alert(title, message, buttons);
}
