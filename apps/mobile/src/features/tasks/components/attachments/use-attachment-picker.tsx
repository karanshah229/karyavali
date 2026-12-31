import * as React from 'react';

import { MAX_PHOTOS_PER_PICK } from '@karyavali/shared';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { PreparedFile } from '@/data/attachments';
import { discardCopy, MediaPreview } from '@/features/media-edit';
import { useInProgress } from '@/lib/in-progress';
import { openSystemSettings } from '@/lib/system-settings';

import { AS } from '../../attachment-strings';
import { chooseFiles, prepareFiles, type PickSource } from '../../data/attachment-files';
import { rejectionLines, type PickedFile } from '../../domain/attachments';

import type { PreparePart } from '../../data/prepare-files';

type PickOptions = {
  /** At most this many (composer strip room). */
  max?: number;
  /** "Add" was pressed, or files were chosen: making them ready can take seconds. */
  onPicked?(): void;
  /** Each file as soon as it is ready. */
  onFile?(file: PreparedFile): void;
};
type Picked = { files: PreparedFile[]; errors: string[]; failed: boolean };
const NOTHING: Picked = { files: [], errors: [], failed: false };

type Preview = {
  photos: PickedFile[];
  max: number;
  /** Everything that was chosen, also with "+" and also what was removed again. */
  seen: PickedFile[];
  /** Null: closed without adding. */
  settle(photos: PreparePart[] | null): void;
};

/**
 * Shared by the Attachments grid, the composer paperclip and "Add a photo to finish": opens a
 * picker, shows photos in the preview first (KD-87), prepares the files, keeps the inline error
 * lines ("{name} is over 10 MB.", "Videos can't be attached.") and shows the "Camera is off" alert
 * when the camera permission was refused.
 */
export function useAttachmentPicker() {
  const [errors, setErrors] = React.useState<string[]>([]);
  const [cameraOff, setCameraOff] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [preparing, setPreparing] = React.useState(false);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  useInProgress(busy);

  const running = React.useRef(false);

  const pickWithErrors = React.useCallback(
    async (source: PickSource, { max, onPicked, onFile }: PickOptions = {}): Promise<Picked> => {
      // A second tap before the first picker opened.
      if (running.current) return NOTHING;
      running.current = true;
      setErrors([]);
      setBusy(true);
      try {
        const chosen = await chooseFiles(source, max);
        if (chosen.cameraDenied) setCameraOff(true);
        let parts: PreparePart[] = chosen.picked;
        if (source !== 'file' && parts.length > 0) {
          const seen = [...chosen.picked];
          const added = await new Promise<PreparePart[] | null>((settle) =>
            setPreview({ photos: chosen.picked, max: max ?? MAX_PHOTOS_PER_PICK, seen, settle }),
          );
          setPreview(null);
          parts = added ?? [];
          // Left out or closed: the picker's copies go, they still have the location in them.
          const kept = new Set(parts.map((photo) => photo.uri));
          seen.filter(({ uri }) => !kept.has(uri)).forEach(({ uri }) => discardCopy(uri));
        }
        if (parts.length === 0) return NOTHING;
        onPicked?.();
        setPreparing(true);
        const outcome = await prepareFiles(parts, onFile);
        const lines = rejectionLines(outcome.rejected);
        setErrors(lines);
        const failed = outcome.rejected.some((r) => r.reason === 'failed');
        return { files: outcome.files, errors: lines, failed };
      } catch {
        return { ...NOTHING, failed: true };
      } finally {
        running.current = false;
        setPreparing(false);
        setBusy(false);
      }
    },
    [],
  );
  const pick = React.useCallback(
    async (source: PickSource, options?: PickOptions) =>
      (await pickWithErrors(source, options)).files,
    [pickWithErrors],
  );

  const element = (
    <>
      <ConfirmDialog
        open={cameraOff}
        onClose={() => setCameraOff(false)}
        title={AS.camera.title}
        description={AS.camera.body}
        confirmLabel={AS.camera.openSettings}
        cancelLabel={AS.camera.cancel}
        onConfirm={() => openSystemSettings()}
      />
      {preview ? (
        <MediaPreview
          photos={preview.photos}
          max={preview.max}
          onMore={async (room) => {
            const { picked } = await chooseFiles('photos', room);
            preview.seen.push(...picked);
            return picked;
          }}
          onAdd={preview.settle}
          onClose={() => preview.settle(null)}
        />
      ) : null}
    </>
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
    /** After "Add": the files are being made ready, on the screen behind. */
    preparing,
    setErrors,
    clearErrors: () => setErrors([]),
    element,
  };
}
