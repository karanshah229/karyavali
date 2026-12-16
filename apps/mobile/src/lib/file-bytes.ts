import { File } from 'expo-file-system';

/** The bytes of a file picked with expo-document-picker. */
export function readPickedBytes(asset: { uri: string }): Promise<Uint8Array> {
  return new File(asset.uri).bytes();
}
