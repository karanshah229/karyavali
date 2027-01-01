import * as React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { MAX_PHOTOS_PER_PICK } from '@karyavali/shared';

import { addAttachment } from '@/data/attachments';
import type { TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';

import { AS } from '../attachment-strings';
import { taskStrings as T } from '../strings';

import type { AttachmentPicker } from '../components/attachments/use-attachment-picker';
import type { PickedFile } from '../domain/attachments';

export type PasteOutcome = { added: number; errors: string[] };
export type PasteFiles = (
  files: PickedFile[],
  /** The photo preview opens (true); it has closed (false). */
  onPreview: (open: boolean) => void,
) => Promise<PasteOutcome>;

/**
 * Files pasted into the notes (KD-8) or, in browsers, pasted or dropped anywhere on the task
 * (KD-87) join its Attachments by the same path as "Add attachment": the preview for photos, smaller
 * pictures, the 10 MB limit, the upload queue that survives going offline, the History line.
 */
export function useReceivedFiles(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  { take, setErrors }: Pick<AttachmentPicker, 'take' | 'setErrors'>,
) {
  const { projectId, id } = task;
  return React.useMemo(() => {
    const receive = (files: PickedFile[], onPreview?: (open: boolean) => void) =>
      take(files, {
        room: () => MAX_PHOTOS_PER_PICK,
        tooMany: fmt(AS.errors.tooManyAtOnce, { n: MAX_PHOTOS_PER_PICK }),
        onFile: (file) => void addAttachment({ projectId, id }, file),
        // "Paste image" on phones adds directly, as before.
        preview: Platform.OS === 'web',
        onPreview,
      });
    return {
      /** The lines about refused files show under the Attachments. */
      onPage: async (files: PickedFile[]) => {
        const { files: added } = await receive(files);
        if (added.length > 0) AccessibilityInfo.announceForAccessibility(T.editor.pasted);
      },
      /** Nothing is written into the notes; they show how it went themselves. */
      inNotes: (async (files, onPreview) => {
        const { files: added, errors } = await receive(files, onPreview);
        setErrors([]);
        return { added: added.length, errors };
      }) satisfies PasteFiles,
    };
  }, [projectId, id, take, setErrors]);
}
