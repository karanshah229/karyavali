import * as React from 'react';

import { MAX_PHOTOS_PER_PICK } from '@karyavali/shared';

import { addAttachment } from '@/data/attachments';
import type { TaskDoc } from '@/data/types';

import { prepareFiles } from '../data/attachment-files';
import { rejectionLines, type PickedFile } from '../domain/attachments';

export type PasteOutcome = { added: number; errors: string[] };

/**
 * KD-8: files pasted into the notes join the task's Attachments by the same path as "Add
 * attachment" (re-encoding, 10 MB limit, upload queue that survives going offline, History line).
 * Nothing is written into the notes. Returns how many were added and the error lines to show.
 */
export function usePasteAttachments(
  task: Pick<TaskDoc, 'projectId' | 'id'> | null,
): ((files: PickedFile[]) => Promise<PasteOutcome>) | undefined {
  const projectId = task?.projectId;
  const id = task?.id;
  return React.useMemo(() => {
    if (!projectId || !id) return undefined;
    return async (files: PickedFile[]) => {
      const outcome = await prepareFiles(files.slice(0, MAX_PHOTOS_PER_PICK));
      for (const file of outcome.files) addAttachment({ projectId, id }, file);
      return { added: outcome.files.length, errors: rejectionLines(outcome.rejected) };
    };
  }, [projectId, id]);
}
