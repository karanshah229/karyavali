import { dropFile, restoreFile } from '@/lib/web/file-store';

import type { OutboxEntry } from './attachment-outbox';

type Files = Pick<OutboxEntry, 'fileUri' | 'thumbUri'>;

/** After a reload: new URLs for the stored files; null when nothing changed. */
export async function restoreOutboxFiles(entry: Files): Promise<Files | null> {
  const fileUri = (await restoreFile(entry.fileUri)) ?? entry.fileUri;
  const thumbUri = entry.thumbUri ? await restoreFile(entry.thumbUri) : null;
  return fileUri === entry.fileUri && thumbUri === entry.thumbUri ? null : { fileUri, thumbUri };
}

export async function deleteOutboxFiles(entry: Files): Promise<void> {
  for (const uri of [entry.fileUri, entry.thumbUri]) if (uri) await dropFile(uri);
}
