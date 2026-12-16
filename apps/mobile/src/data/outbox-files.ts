import type { OutboxEntry } from './attachment-outbox';

type Files = Pick<OutboxEntry, 'fileUri' | 'thumbUri'>;

/** Phones: the copies are ordinary files and still there after a restart. */
export async function restoreOutboxFiles(_entry: Files): Promise<Files | null> {
  return null;
}

/** Deletes local copies (best effort; expo-file-system loaded lazily). */
export async function deleteOutboxFiles(entry: Files): Promise<void> {
  try {
    const { File } = await import('expo-file-system');
    for (const uri of [entry.fileUri, entry.thumbUri]) {
      if (!uri) continue;
      const f = new File(uri);
      if (f.exists) f.delete();
    }
  } catch {
    // Already gone.
  }
}
