/** Web: the picker hands over the browser's File; its `uri` is a fallback. */
export async function readPickedBytes(asset: { uri: string; file?: File }): Promise<Uint8Array> {
  const buffer = asset.file
    ? await asset.file.arrayBuffer()
    : await (await fetch(asset.uri)).arrayBuffer();
  return new Uint8Array(buffer);
}
