import * as React from 'react';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { PreparedFile } from '@/data/attachments';
import { useInProgress } from '@/lib/in-progress';
import { openSystemSettings } from '@/lib/system-settings';

import { AS } from '../../attachment-strings';
import { pickAttachments, type PickSource } from '../../data/attachment-files';
import { rejectionLines } from '../../domain/attachments';

/**
 * Shared by the Attachments grid and the composer paperclip: opens a picker, prepares the files,
 * keeps the inline error lines ("{name} is over 10 MB.", "Videos can't be attached.") and shows
 * the "Camera is off" alert when the camera permission was refused.
 */
export function useAttachmentPicker() {
  const [errors, setErrors] = React.useState<string[]>([]);
  const [cameraOff, setCameraOff] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  useInProgress(busy);

  const pickWithErrors = React.useCallback(
    async (source: PickSource, max?: number, onPicked?: () => void) => {
      setErrors([]);
      setBusy(true);
      try {
        const outcome = await pickAttachments(source, max, onPicked);
        if (outcome.cameraDenied) setCameraOff(true);
        const lines = rejectionLines(outcome.rejected);
        setErrors(lines);
        const failed = outcome.rejected.some((r) => r.reason === 'failed');
        return { files: outcome.files, errors: lines, failed };
      } catch {
        return { files: [] as PreparedFile[], errors: [], failed: true };
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  const pick = React.useCallback(
    async (source: PickSource, max?: number) => (await pickWithErrors(source, max)).files,
    [pickWithErrors],
  );

  const element = (
    <ConfirmDialog
      open={cameraOff}
      onClose={() => setCameraOff(false)}
      title={AS.camera.title}
      description={AS.camera.body}
      confirmLabel={AS.camera.openSettings}
      cancelLabel={AS.camera.cancel}
      onConfirm={() => openSystemSettings()}
    />
  );

  return {
    pick,
    /**
     * With the lines about files that were refused, for a place that does not show `errors`;
     * `failed`: something went wrong, rather than a file being refused or nothing chosen.
     */
    pickWithErrors,
    errors,
    busy,
    setErrors,
    clearErrors: () => setErrors([]),
    element,
  };
}
