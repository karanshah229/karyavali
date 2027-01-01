import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

/** False in an app from before 0.8.0: nothing records or plays there, voice notes are files. */
export function hasNativeAudio(): boolean {
  return Platform.OS === 'android' && requireOptionalNativeModule('ExpoAudio') != null;
}

/** expo-audio, loaded on first use: loading it in an app without its native part throws. */
export function audio(): typeof import('expo-audio') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- must stay lazy, see above
  return require('expo-audio') as typeof import('expo-audio');
}
