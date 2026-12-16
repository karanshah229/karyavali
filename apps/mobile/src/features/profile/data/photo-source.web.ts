import * as ImagePicker from 'expo-image-picker';

import { takePhoto } from '@/lib/web/camera';
import { cropSquare } from '@/lib/web/crop';

/** Web: the file chooser or webcam, then a crop dialog in place of the phone's photo editor. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<string | null> {
  let uri: string | null = null;
  if (source === 'camera') {
    const result = await takePhoto();
    if (result.kind === 'photo') uri = result.photo.uri;
  } else {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
    if (!result.canceled) uri = result.assets[0]?.uri ?? null;
  }
  return uri ? cropSquare(uri) : null;
}
