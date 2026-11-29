import * as Clipboard from 'expo-clipboard';
import { AccessibilityInfo } from 'react-native';

import { toast } from '@/components/ui/toast';

import { taskStrings as T } from '../strings';

/** Copies text, confirms with a short toast and a screen-reader announcement. */
export function copyText(text: string): void {
  void Clipboard.setStringAsync(text).then(() => {
    toast(T.detail.copied);
    AccessibilityInfo.announceForAccessibility(T.detail.copied);
  });
}
