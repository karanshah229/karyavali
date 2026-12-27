import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform, Share } from 'react-native';

import {
  IMAGE_JPEG_QUALITY,
  IMAGE_MAX_EDGE,
  MAX_PHOTOS_PER_PICK,
  THUMB_MAX_EDGE,
  isImageMime,
} from '@karyavali/shared';

import type { PreparedFile } from '@/data/attachments';

import {
  finalCheck,
  imagePlan,
  mimeOf,
  nameOf,
  precheck,
  type PickedFile,
  type Rejection,
} from '../domain/attachments';

/**
 * Picking and preparing attachments on the phone (ux-spec 12.4.5):
 * - "Choose photos": the system photo picker (no library permission), up to 10 at once.
 * - "Take photo": camera permission asked only now; denied → the caller shows "Camera is off".
 * - "Choose file": the document picker (any type; videos are refused).
 *
 * Every image (except GIF) is decoded and re-encoded with expo-image-manipulator: long edge
 * 2048 px, JPEG 0.8 (PNG stays PNG), HEIC converted. Re-encoding writes a fresh file from pixels
 * only, so EXIF (GPS location, camera, time) is not carried over. A 512 px JPEG thumbnail is
 * made the same way. Prepared files are copied to the app's document folder so a queued upload
 * survives restarts and cache clean-up.
 */

export type PickSource = 'camera' | 'photos' | 'file';

export type PickOutcome = {
  files: PreparedFile[];
  rejected: Rejection[];
  /** Camera permission refused ("Camera is off" alert). */
  cameraDenied?: boolean;
};

const EMPTY: PickOutcome = { files: [], rejected: [] };

function outboxDir(): Directory {
  const dir = new Directory(Paths.document, 'attachment-outbox');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

let seq = 0;
function uniqueName(name: string): string {
  seq += 1;
  return `${Date.now()}-${seq}-${name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

/** Copies a file into the outbox folder; returns the new URI. */
function keep(uri: string, name: string): string {
  const target = new File(outboxDir(), uniqueName(name));
  new File(uri).copySync(target);
  return target.uri;
}

async function prepareImage(file: PickedFile, mime: string, name: string): Promise<PreparedFile> {
  const plan = imagePlan({ name, width: file.width, height: file.height, mime });
  // Made smaller while it is decoded: a camera photo is never in memory at its full size.
  const image = await ImageManipulator.manipulate(file.uri, {
    maxWidth: IMAGE_MAX_EDGE,
    maxHeight: IMAGE_MAX_EDGE,
  }).renderAsync();
  const saved = await image.saveAsync({
    format: plan.format === 'png' ? SaveFormat.PNG : SaveFormat.JPEG,
    compress: IMAGE_JPEG_QUALITY,
  });
  // From the picture in memory, not by reading the saved file again.
  const thumbImage = await ImageManipulator.manipulate(image, {
    maxWidth: THUMB_MAX_EDGE,
    maxHeight: THUMB_MAX_EDGE,
  }).renderAsync();
  const thumb = await thumbImage.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  const size = new File(saved.uri).size;
  return {
    name: plan.name,
    mime: plan.mime,
    size,
    uri: keep(saved.uri, plan.name),
    thumbUri: keep(thumb.uri, `thumb-${plan.name.replace(/\.[a-z]+$/i, '')}.jpg`),
    width: saved.width || null,
    height: saved.height || null,
  };
}

/** GIFs keep their animation: uploaded as picked, the thumbnail is a still JPEG. */
async function prepareGif(file: PickedFile, name: string): Promise<PreparedFile> {
  const thumbCtx = ImageManipulator.manipulate(file.uri);
  const w = file.width ?? 0;
  const h = file.height ?? 0;
  thumbCtx.resize(w >= h ? { width: 512 } : { height: 512 });
  const thumb = await (
    await thumbCtx.renderAsync()
  ).saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.7,
  });
  return {
    name,
    mime: 'image/gif',
    size: file.size ?? new File(file.uri).size,
    uri: keep(file.uri, name),
    thumbUri: keep(thumb.uri, 'thumb.jpg'),
    width: w || null,
    height: h || null,
  };
}

/** Compress / copy picked files; refuses videos and files over 10 MB (after compression). */
export async function prepareFiles(picked: readonly PickedFile[]): Promise<PickOutcome> {
  const files: PreparedFile[] = [];
  const rejected: Rejection[] = [];
  for (const [i, file] of picked.entries()) {
    const early = precheck(file, i);
    if (early) {
      rejected.push(early);
      continue;
    }
    const mime = mimeOf(file);
    const name = nameOf(file, mime, i);
    try {
      let prepared: PreparedFile;
      if (mime === 'image/gif') prepared = await prepareGif(file, name);
      else if (isImageMime(mime)) prepared = await prepareImage(file, mime, name);
      else {
        const size = file.size ?? new File(file.uri).size;
        prepared = {
          name,
          mime,
          size,
          uri: '',
          thumbUri: null,
          width: null,
          height: null,
        };
        const tooBig = finalCheck(prepared);
        if (tooBig) {
          rejected.push(tooBig);
          continue;
        }
        prepared.uri = keep(file.uri, name);
      }
      const late = finalCheck(prepared);
      if (late) {
        rejected.push(late);
        continue;
      }
      files.push(prepared);
    } catch {
      rejected.push({ name, reason: 'failed' });
    }
  }
  return { files, rejected };
}

/**
 * Opens a picker and prepares what was chosen. `max` caps the count (composer strip room).
 * `onPicked` runs in between: something was chosen, and preparing it can take seconds.
 */
export async function pickAttachments(
  source: PickSource,
  max = MAX_PHOTOS_PER_PICK,
  onPicked?: () => void,
): Promise<PickOutcome> {
  if (max <= 0) return EMPTY;
  if (source === 'file') {
    const result = await DocumentPicker.getDocumentAsync({
      multiple: max > 1,
      copyToCacheDirectory: true,
      type: '*/*',
    });
    if (result.canceled) return EMPTY;
    onPicked?.();
    return prepareFiles(
      result.assets.slice(0, max).map((a) => ({
        uri: a.uri,
        name: a.name,
        mime: a.mimeType ?? null,
        size: a.size ?? null,
      })),
    );
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
  };
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { ...EMPTY, cameraDenied: true };
  }
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: max > 1,
          selectionLimit: Math.min(max, MAX_PHOTOS_PER_PICK),
          orderedSelection: true,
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

// ---------- open, share, save ----------

/** Local copy of an attachment in the cache (downloaded once). */
async function cached(attachmentId: string, name: string, url: string): Promise<File> {
  const dir = new Directory(Paths.cache, 'attachments', attachmentId);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, name.replace(/[/\\]/g, '_'));
  if (file.exists && file.size > 0) return file;
  return File.downloadFileAsync(url, file, { idempotent: true });
}

export type OpenResult = 'opened' | 'no_app' | 'offline' | 'failed';

/** Files: download to the cache, then Quick Look (iOS) or the "Open with" chooser (Android). */
export async function openFile(
  att: { id: string; name: string; mime: string },
  url: string | null,
  online: boolean,
): Promise<OpenResult> {
  try {
    const dir = new Directory(Paths.cache, 'attachments', att.id);
    const local = new File(dir, att.name.replace(/[/\\]/g, '_'));
    if (!local.exists && (!online || !url)) return 'offline';
    const file = local.exists ? local : await cached(att.id, att.name, url as string);
    if (!(await file.canPreview({ mimeType: att.mime }))) return 'no_app';
    await file.preview({ title: att.name, mimeType: att.mime });
    return 'opened';
  } catch {
    return 'failed';
  }
}

/** "Share": the system share sheet with the file (downloaded first). */
export async function shareFile(
  att: { id: string; name: string; mime: string },
  url: string,
): Promise<void> {
  const file = await cached(att.id, att.name, url);
  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: att.mime, dialogTitle: att.name });
    return;
  }
  await Share.share({ url: file.uri, message: att.name });
}

export type SaveResult = 'saved' | 'denied' | 'failed';

/** "Save to Photos" (iOS, add-only access) / "Save to device" (Android: Pictures). */
export async function saveImage(
  att: { id: string; name: string },
  url: string,
): Promise<SaveResult> {
  try {
    const MediaLibrary = await import('expo-media-library');
    const permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
    if (!permission.granted && Platform.OS === 'ios') return 'denied';
    const file = await cached(att.id, att.name, url);
    await MediaLibrary.Asset.create(file.uri);
    return 'saved';
  } catch {
    return 'failed';
  }
}
