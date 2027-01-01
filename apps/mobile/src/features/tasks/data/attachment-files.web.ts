import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { MAX_PHOTOS_PER_PICK } from '@karyavali/shared';

import type { PreparedFile } from '@/data/attachments';
import { takePhoto } from '@/lib/web/camera';
import { downloadBlob, fetchBlob } from '@/lib/web/download';
import { keepFile } from '@/lib/web/file-store';

import { prepareWith, type PreparePart, type PrepareOutcome } from './prepare-files';

import type { ChooseOutcome, OpenResult, PickSource, SaveResult } from './attachment-files';

export type { ChooseOutcome, OpenResult, PickSource, SaveResult };

/**
 * Attachments on web: file choosers instead of the camera roll, and downloads instead of the
 * share sheet. Files are kept in the browser's database until uploaded, so closing the tab does
 * not lose them.
 */
const NOTHING: ChooseOutcome = { picked: [] };

export function prepareFiles(
  picked: readonly PreparePart[],
  onFile?: (file: PreparedFile) => void,
): Promise<PrepareOutcome> {
  return prepareWith((uri) => keepFile(uri), picked, onFile);
}

export async function chooseFiles(
  source: PickSource,
  max = MAX_PHOTOS_PER_PICK,
): Promise<ChooseOutcome> {
  if (max <= 0) return NOTHING;
  if (source === 'file') {
    const result = await DocumentPicker.getDocumentAsync({
      multiple: max > 1,
      type: '*/*',
      base64: false,
    });
    if (result.canceled) return NOTHING;
    return {
      picked: result.assets.slice(0, max).map((a) => ({
        // The picked File itself, so large files are not copied into a data: URL.
        uri: a.file ? URL.createObjectURL(a.file) : a.uri,
        name: a.name,
        mime: a.mimeType ?? null,
        size: a.size ?? null,
      })),
    };
  }
  if (source === 'camera') {
    const shot = await takePhoto();
    if (shot.kind === 'denied') return { ...NOTHING, cameraDenied: true };
    if (shot.kind !== 'photo') return NOTHING;
    return { picked: [{ ...shot.photo, name: null, mime: 'image/jpeg', size: null }] };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
    allowsMultipleSelection: max > 1,
    selectionLimit: Math.min(max, MAX_PHOTOS_PER_PICK),
  });
  if (result.canceled) return NOTHING;
  return {
    picked: result.assets.slice(0, max).map((a) => ({
      uri: a.uri,
      name: a.fileName ?? null,
      mime: a.mimeType ?? null,
      size: a.fileSize ?? null,
      width: a.width,
      height: a.height,
      kind: a.type ?? null,
    })),
  };
}

/** Files download; the browser decides how to open them. */
export async function openFile(
  att: { id: string; name: string; mime: string },
  url: string | null,
  online: boolean,
): Promise<OpenResult> {
  if (!online || !url) return 'offline';
  try {
    downloadBlob(await fetchBlob(url), att.name);
    return 'opened';
  } catch {
    return 'failed';
  }
}

/** The browser's share panel when it takes files (phones), else a download. */
export async function shareFile(
  att: { id: string; name: string; mime: string },
  url: string,
): Promise<void> {
  const blob = await fetchBlob(url);
  const data = { files: [new File([blob], att.name, { type: att.mime })] };
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if ((error as { name?: string }).name === 'AbortError') return;
    }
  }
  downloadBlob(blob, att.name);
}

export async function saveImage(
  att: { id: string; name: string },
  url: string,
): Promise<SaveResult> {
  try {
    downloadBlob(await fetchBlob(url), att.name);
    return 'saved';
  } catch {
    return 'failed';
  }
}
