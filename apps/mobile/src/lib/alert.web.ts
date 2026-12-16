import type { AlertButton } from 'react-native';

/**
 * React Native Web has no Alert. The browser's own dialog: OK runs the first button that is not
 * the cancel one, Cancel (or Escape) runs the cancel button.
 */
export function systemAlert(title: string, message?: string, buttons: AlertButton[] = []): void {
  const text = message ? `${title}\n\n${message}` : title;
  const cancel = buttons.find((b) => b.style === 'cancel');
  const action = buttons.find((b) => b.style !== 'cancel');
  if (!cancel) {
    window.alert(text);
    action?.onPress?.();
    return;
  }
  if (window.confirm(text)) action?.onPress?.();
  else cancel.onPress?.();
}
