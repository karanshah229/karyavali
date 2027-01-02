import * as React from 'react';

import { MAX_PHOTOS_PER_PICK } from '@karyavali/shared';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { PreparedFile } from '@/data/attachments';
import { discardCopy, MediaPreview } from '@/features/media-edit';
import { voiceFileName, VoiceRecorder, type Recording } from '@/features/voice';
import { useInProgress } from '@/lib/in-progress';
import { openSystemSettings } from '@/lib/system-settings';

import { AS } from '../../attachment-strings';
import { chooseFiles, prepareFiles, type PickSource } from '../../data/attachment-files';
import { splitPhotos } from '../../data/split-photos';
import { rejectionLines, type PickedFile, type Rejection } from '../../domain/attachments';

import type { PreparePart } from '../../data/prepare-files';

/** What an Add menu offers: the pickers, and recording a voice note (KD-87). */
export type AddSource = PickSource | 'voice';

type PickOptions = {
  /** At most this many (composer strip room). */
  max?: number;
  /** "Add" was pressed, or files were chosen: making them ready can take seconds. */
  onPicked?(): void;
  /** Each file as soon as it is ready. */
  onFile?(file: PreparedFile): void;
};
type TakeOptions = {
  /** Asked when it is this batch's turn. */
  room(): number;
  /** The line when there are more files than that. */
  tooMany: string;
  onFile(file: PreparedFile): void;
  /** False: photos are added directly too. */
  preview?: boolean;
  /** The preview opens (true); it has closed and the focus is free again (false). */
  onPreview?(open: boolean): void;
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
type VoiceSheet = { settle(recording: Recording | null): void };

/**
 * Shared by the Attachments grid, the composer paperclip, "Add a photo to finish" and, in browsers,
 * paste and drop: opens a picker or takes the files, shows photos in the preview first (KD-87),
 * prepares the files, keeps the inline error lines ("{name} is over 10 MB.", "Videos can't be
 * attached.") and shows the "Camera is off" alert when the camera permission was refused.
 */
export function useAttachmentPicker() {
  const [errors, setErrors] = React.useState<string[]>([]);
  const [cameraOff, setCameraOff] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [preparing, setPreparing] = React.useState(false);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [voice, setVoice] = React.useState<VoiceSheet | null>(null);
  useInProgress(busy);

  const running = React.useRef<Promise<Picked> | null>(null);
  const previewClosed = React.useRef<(() => void) | null>(null);
  // After the preview has left the page: until then it takes the focus back.
  React.useEffect(() => {
    if (preview) return;
    const closed = previewClosed.current;
    previewClosed.current = null;
    closed?.();
  }, [preview]);

  const start = React.useCallback((work: () => Promise<Picked>): Promise<Picked> => {
    setErrors([]);
    setBusy(true);
    const run = work()
      .catch(() => ({ ...NOTHING, failed: true }))
      .finally(() => {
        running.current = null;
        setPreparing(false);
        setBusy(false);
      });
    running.current = run;
    return run;
  }, []);

  /** Shows the photos; resolves to the ones to add, with their edits. */
  const review = React.useCallback(async (photos: PickedFile[], max: number) => {
    const seen = [...photos];
    const added = await new Promise<PreparePart[] | null>((settle) =>
      setPreview({ photos, max, seen, settle }),
    );
    setPreview(null);
    const parts = added ?? [];
    // Left out or closed: the picker's copies go, they still have the location in them.
    const kept = new Set(parts.map((photo) => photo.uri));
    seen.filter(({ uri }) => !kept.has(uri)).forEach(({ uri }) => discardCopy(uri));
    return parts;
  }, []);

  /** Opens the recorder; resolves to the voice note, or to nothing. */
  const record = React.useCallback(async (): Promise<PreparePart[]> => {
    const made = await new Promise<Recording | null>((settle) => setVoice({ settle }));
    setVoice(null);
    if (!made) return [];
    const { uri, mime, durationMs } = made;
    return [{ uri, mime, durationMs, name: voiceFileName(new Date(), mime), size: null }];
  }, []);

  const pickWithErrors = React.useCallback(
    async (source: AddSource, { max, onPicked, onFile }: PickOptions = {}): Promise<Picked> => {
      // A second tap before the first picker opened.
      if (running.current) return NOTHING;
      return start(async () => {
        let parts: PreparePart[];
        if (source === 'voice') parts = await record();
        else {
          const chosen = await chooseFiles(source, max);
          if (chosen.cameraDenied) setCameraOff(true);
          parts = chosen.picked;
          if (source !== 'file' && parts.length > 0)
            parts = await review(chosen.picked, max ?? MAX_PHOTOS_PER_PICK);
        }
        if (parts.length === 0) return NOTHING;
        onPicked?.();
        setPreparing(true);
        const outcome = await prepareFiles(parts, onFile);
        const lines = rejectionLines(outcome.rejected);
        setErrors(lines);
        const failed = outcome.rejected.some((r) => r.reason === 'failed');
        return { files: outcome.files, errors: lines, failed };
      });
    },
    [start, review, record],
  );
  const pick = React.useCallback(
    async (source: AddSource, options?: PickOptions) =>
      (await pickWithErrors(source, options)).files,
    [pickWithErrors],
  );

  /** Pasted or dropped files: documents are added at once, photos after the preview. */
  const take = React.useCallback(
    async (
      received: readonly PickedFile[],
      { room, tooMany, onFile, preview: withPreview = true, onPreview }: TakeOptions,
    ): Promise<Picked> => {
      // Unlike a button, a paste can't be greyed out: it waits for the files before it.
      while (running.current) await running.current;
      return start(async () => {
        const max = room();
        const taken = received.slice(0, max);
        received.slice(max).forEach(({ uri }) => discardCopy(uri));
        const { photos, others } = withPreview
          ? await splitPhotos(taken)
          : { photos: [], others: taken };
        const files: PreparedFile[] = [];
        const rejected: Rejection[] = [];
        let lines: string[] = [];
        const prepare = async (parts: readonly PreparePart[]) => {
          if (parts.length > 0) {
            setPreparing(true);
            const outcome = await prepareFiles(parts, onFile);
            setPreparing(false);
            files.push(...outcome.files);
            rejected.push(...outcome.rejected);
          }
          lines = [...(received.length > max ? [tooMany] : []), ...rejectionLines(rejected)];
          setErrors(lines);
        };
        await prepare(others);
        if (photos.length > 0) {
          onPreview?.(true);
          previewClosed.current = () => onPreview?.(false);
          await prepare(await review(photos, max - others.length));
        }
        return { files, errors: lines, failed: rejected.some((r) => r.reason === 'failed') };
      });
    },
    [start, review],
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
          onClose={() => {
            // Once, in a test, the preview was gone by itself (KD-87): without this line in the log it
            // was taken off the page, not closed.
            console.info('[karyavali] photo preview closed without adding');
            preview.settle(null);
          }}
        />
      ) : null}
      {voice ? <VoiceRecorder onDone={voice.settle} /> : null}
    </>
  );

  return {
    pick,
    /**
     * With the lines about files that were refused, for a place that does not show `errors`;
     * `failed`: something went wrong, rather than a file being refused or nothing chosen.
     */
    pickWithErrors,
    take,
    errors,
    busy,
    /** After "Add": the files are being made ready, on the screen behind. */
    preparing,
    setErrors,
    clearErrors: () => setErrors([]),
    element,
  };
}

export type AttachmentPicker = ReturnType<typeof useAttachmentPicker>;
