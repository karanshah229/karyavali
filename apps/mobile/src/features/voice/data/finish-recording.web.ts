import type { Recording } from '../domain/recording';

/**
 * A browser's recording as a file that plays and seeks everywhere (KD-87). Chrome and Safari write
 * MP4 in pieces, Firefox writes WebM or Ogg, all without a length in them. Mediabunny copies the
 * sound as it is into an ordinary MP4. It is its own download (about 100 KB), fetched when the
 * recorder opens.
 */
const load = () => import('mediabunny');

export function preloadFinisher(): void {
  load().catch(() => undefined);
}

async function intoMp4(blob: Blob): Promise<{ blob: Blob; durationMs: number }> {
  const { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, OGG, Output, WEBM } =
    await load();
  const input = new Input({ source: new BlobSource(blob), formats: [MP4, WEBM, OGG] });
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const conversion = await Conversion.init({ input, output, showWarnings: false });
  if (!conversion.isValid) throw new Error('this recording does not fit into MP4');
  await conversion.execute();
  if (!target.buffer) throw new Error('nothing written');
  const made = new Blob([target.buffer], { type: 'audio/mp4' });
  const check = new Input({ source: new BlobSource(made), formats: [MP4] });
  return { blob: made, durationMs: Math.round((await check.computeDuration()) * 1000) };
}

/** `measuredMs`: by the clock, for when the file can't be read. */
export async function finishRecording(blob: Blob, measuredMs: number): Promise<Recording> {
  try {
    const made = await intoMp4(blob);
    return { uri: URL.createObjectURL(made.blob), mime: 'audio/mp4', durationMs: made.durationMs };
  } catch (error) {
    // Offline before the download was there, or a format it doesn't know. The recording counts more
    // than its container: it goes out as the browser wrote it, and plays in most places.
    console.warn('[karyavali] voice note kept in the format of the browser', error);
    const [mime = 'audio/webm'] = blob.type.split(';');
    return { uri: URL.createObjectURL(blob), mime, durationMs: Math.round(measuredMs) };
  }
}
