import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { IMAGE_JPEG_QUALITY, MAX_PHOTOS_PER_PICK, isImageMime } from '@karyavali/shared';

import type { PreparedFile } from '@/data/attachments';
import { takePhoto } from '@/lib/web/camera';
import { downloadBlob, fetchBlob } from '@/lib/web/download';
import { keepFile } from '@/lib/web/file-store';

import {
  finalCheck,
  imagePlan,
  mimeOf,
  nameOf,
  precheck,
  resizedSize,
  type PickedFile,
} from '../domain/attachments';

import type { OpenResult, PickOutcome, PickSource, SaveResult } from './attachment-files';

export type { OpenResult, PickOutcome, PickSource, SaveResult };

/**
 * Attachments on web: file choosers instead of the camera roll, and downloads instead of the
 * share sheet. Images go through the same re-encoding as on phones (smaller, no EXIF). Files are
 * kept in the browser's database until uploaded, so closing the tab does not lose them.
 */
const EMPTY: PickOutcome = { files: [], rejected: [] };

const sizeOf = async (uri: string) => (await fetchBlob(uri)).size;

async function thumbnail(uri: string, resize: { width?: number; height?: number }) {
  const context = ImageManipulator.manipulate(uri);
  context.resize(resize);
  const image = await context.renderAsync();
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 })).uri;
}

async function prepareImage(file: PickedFile, mime: string, name: string): Promise<PreparedFile> {
  const plan = imagePlan({ name, width: file.width, height: file.height, mime });
  const main = ImageManipulator.manipulate(file.uri);
  if (plan.resize) main.resize(plan.resize);
  const image = await main.renderAsync();
  const saved = await image.saveAsync({
    format: plan.format === 'png' ? SaveFormat.PNG : SaveFormat.JPEG,
    compress: IMAGE_JPEG_QUALITY,
  });
  const dims =
    saved.width && saved.height
      ? { width: saved.width, height: saved.height }
      : resizedSize(file.width ?? 0, file.height ?? 0, plan.resize);
  return {
    name: plan.name,
    mime: plan.mime,
    size: await sizeOf(saved.uri),
    uri: saved.uri,
    thumbUri: await thumbnail(saved.uri, plan.thumbResize),
    width: dims.width || null,
    height: dims.height || null,
  };
}

async function prepareOther(file: PickedFile, mime: string, name: string): Promise<PreparedFile> {
  const gif = mime === 'image/gif';
  const w = file.width ?? 0;
  const h = file.height ?? 0;
  return {
    name,
    mime,
    size: file.size ?? (await sizeOf(file.uri)),
    uri: file.uri,
    thumbUri: gif ? await thumbnail(file.uri, w >= h ? { width: 512 } : { height: 512 }) : null,
    width: gif ? w || null : null,
    height: gif ? h || null : null,
  };
}

export async function prepareFiles(picked: readonly PickedFile[]): Promise<PickOutcome> {
  const outcome: PickOutcome = { files: [], rejected: [] };
  for (const [i, file] of picked.entries()) {
    const early = precheck(file, i);
    if (early) {
      outcome.rejected.push(early);
      continue;
    }
    const mime = mimeOf(file);
    const name = nameOf(file, mime, i);
    try {
      const prepared =
        isImageMime(mime) && mime !== 'image/gif'
          ? await prepareImage(file, mime, name)
          : await prepareOther(file, mime, name);
      const late = finalCheck(prepared);
      if (late) {
        outcome.rejected.push(late);
        continue;
      }
      outcome.files.push({
        ...prepared,
        uri: await keepFile(prepared.uri),
        thumbUri: prepared.thumbUri ? await keepFile(prepared.thumbUri) : null,
      });
    } catch {
      outcome.rejected.push({ name, reason: 'failed' });
    }
  }
  return outcome;
}

export async function pickAttachments(
  source: PickSource,
  max = MAX_PHOTOS_PER_PICK,
  onPicked?: () => void,
): Promise<PickOutcome> {
  if (max <= 0) return EMPTY;
  if (source === 'file') {
    const result = await DocumentPicker.getDocumentAsync({
      multiple: max > 1,
      type: '*/*',
      base64: false,
    });
    if (result.canceled) return EMPTY;
    onPicked?.();
    return prepareFiles(
      result.assets.slice(0, max).map((a) => ({
        // The picked File itself, so large files are not copied into a data: URL.
        uri: a.file ? URL.createObjectURL(a.file) : a.uri,
        name: a.name,
        mime: a.mimeType ?? null,
        size: a.size ?? null,
      })),
    );
  }
  if (source === 'camera') {
    const shot = await takePhoto();
    if (shot.kind === 'denied') return { ...EMPTY, cameraDenied: true };
    if (shot.kind !== 'photo') return EMPTY;
    onPicked?.();
    return prepareFiles([{ ...shot.photo, name: null, mime: 'image/jpeg', size: null }]);
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
    allowsMultipleSelection: max > 1,
    selectionLimit: Math.min(max, MAX_PHOTOS_PER_PICK),
  });
  if (result.canceled) return EMPTY;
  onPicked?.();
  return prepareFiles(
    result.assets.slice(0, max).map((a) => ({
      uri: a.uri,
      name: a.fileName ?? null,
      mime: a.mimeType ?? null,
      size: a.fileSize ?? null,
      width: a.width,
      height: a.height,
      kind: a.type ?? null,
    })),
  );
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
