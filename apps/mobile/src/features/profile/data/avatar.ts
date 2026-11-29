import { deleteObject, getDownloadURL, putFile, ref } from '@react-native-firebase/storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { storage } from '@/lib/firebase';
import { updateProfile } from '@/lib/firebase/callables';

/** Longest side of the uploaded avatar. */
export const AVATAR_SIZE = 512;

/** Storage path of a person's avatar (storage.rules: avatars/{pid}/{file}, owner writes). */
export function avatarPath(pid: string): string {
  return `avatars/${pid}/avatar.jpg`;
}

/**
 * Lets the user pick a square photo. Library: the system photo picker (no permission needed).
 * Camera: permission asked only now (ux-spec O5). Returns a local file URI, or null if cancelled.
 */
export async function pickPhoto(source: 'camera' | 'library'): Promise<string | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  };
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return null;
  }
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return null;
  return result.assets[0]?.uri ?? null;
}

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
