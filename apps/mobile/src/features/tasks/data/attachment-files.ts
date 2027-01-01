import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform, Share } from 'react-native';

import { MAX_PHOTOS_PER_PICK } from '@karyavali/shared';

import type { PreparedFile } from '@/data/attachments';
import { discardCopy } from '@/features/media-edit';

import { prepareWith, type PreparePart, type PrepareOutcome } from './prepare-files';

import type { PickedFile } from '../domain/attachments';

/**
 * Choosing and preparing attachments on the phone (ux-spec 12.4.5), two steps since KD-87, with the
 * preview between them for photos:
 * - "Choose photos": the system photo picker (no library permission), up to 10 at once.
 * - "Take photo": camera permission asked only now; denied → the caller shows "Camera is off".
 * - "Choose file": the document picker (any type; videos are refused).
 *
 * Prepared files (prepare-files.ts) are copied to the app's document folder so a queued upload
 * survives restarts and cache clean-up.
 */

export type PickSource = 'camera' | 'photos' | 'file';

export type ChooseOutcome = {
  picked: PickedFile[];
  /** Camera permission refused ("Camera is off" alert). */
  cameraDenied?: boolean;
};

const NOTHING: ChooseOutcome = { picked: [] };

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

/** Moves a working copy into the outbox folder; returns the new URI. */
function keep(uri: string, name: string): string {
  const target = new File(outboxDir(), uniqueName(name));
  new File(uri).copySync(target);
  discardCopy(uri);
  return target.uri;
}

/** Makes chosen files ready one after the other; `onFile` gets each as soon as it is. */
export function prepareFiles(
  picked: readonly PreparePart[],
  onFile?: (file: PreparedFile) => void,
): Promise<PrepareOutcome> {
  return prepareWith(async (uri, name) => keep(uri, name), picked, onFile);
}

/** Opens a picker or the camera. `max` caps the count (composer strip room). */
export async function chooseFiles(
  source: PickSource,
  max = MAX_PHOTOS_PER_PICK,
): Promise<ChooseOutcome> {
  if (max <= 0) return NOTHING;
  if (source === 'file') {
    const result = await DocumentPicker.getDocumentAsync({
      multiple: max > 1,
      copyToCacheDirectory: true,
      type: '*/*',
    });
    if (result.canceled) return NOTHING;
    return {
      picked: result.assets.slice(0, max).map((a) => ({
        uri: a.uri,
        name: a.name,
        mime: a.mimeType ?? null,
        size: a.size ?? null,
      })),
    };
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
  };
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { ...NOTHING, cameraDenied: true };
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
