import { AppState, Keyboard, TextInput } from 'react-native';

import { isSheetClosing } from '@/components/ui/sheet-queue';
import { useAttachmentOutbox } from '@/data/attachment-outbox';
import { isInProgress } from '@/lib/in-progress';

import type { Activity } from '../domain/update-prompt';

/** What the person is doing right now. */
export function currentActivity(): Activity {
  return {
    appActive: AppState.currentState === 'active',
    typing: TextInput.State.currentlyFocusedInput() != null || Keyboard.isVisible(),
    inProgress: isInProgress() || isSheetClosing(),
    uploading: Object.values(useAttachmentOutbox.getState().entries).some(
      (e) => e.state === 'uploading',
    ),
  };
}
