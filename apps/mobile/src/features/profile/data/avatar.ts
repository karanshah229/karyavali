import { deleteObject, getDownloadURL, putFile, ref } from '@react-native-firebase/storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { storage } from '@/lib/firebase';
import { updateProfile } from '@/lib/firebase/callables';

/** Longest side of the uploaded avatar. */
export const AVATAR_SIZE = 512;

/** Storage path of a person's avatar (storage.rules: avatars/{pid}/{file}, owner writes). */
export function avatarPath(pid: string): string {
  return `avatars/${pid}/avatar.jpg`;
}

export { pickPhoto } from './photo-source';

/** Resizes to {@link AVATAR_SIZE} px and compresses to JPEG. */
export async function prepareAvatar(localUri: string): Promise<string> {
  const context = ImageManipulator.manipulate(localUri);
  context.resize({ width: AVATAR_SIZE, height: AVATAR_SIZE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return saved.uri;
}

/**
 * Uploads the avatar and saves its URL on the profile. Resolves with the download URL; rejects
 * when the upload or the profile update fails (the caller shows "Photo didn't upload").
 */
export async function uploadAvatar(pid: string, localUri: string): Promise<string> {
  const file = await prepareAvatar(localUri);
  const target = ref(storage(), avatarPath(pid));
  await putFile(target, file, { contentType: 'image/jpeg', cacheControl: 'public,max-age=3600' });
  // The object path is reused, so a version parameter makes caches pick up a new photo.
  const url = `${await getDownloadURL(target)}&v=${Date.now()}`;
  await updateProfile({ avatarUrl: url });
  return url;
}

/** Removes the avatar from the profile and Storage. */
export async function removeAvatar(pid: string): Promise<void> {
  await updateProfile({ avatarUrl: null });
  try {
    await deleteObject(ref(storage(), avatarPath(pid)));
  } catch {
    // Already gone, or never uploaded.
  }
}
