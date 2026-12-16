import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref } from 'firebase/storage';

import type { ExportRequest, ExportResult } from '@karyavali/shared';

import { functions, storage } from '@/lib/firebase/index.web';
import { downloadBlob, fetchBlob } from '@/lib/web/download';

import { exportErrorKind, type ExportErrorKind } from '../domain/export';

/** P12 Export on web: the same callable; the file is kept in memory and saved as a download. */

export class ExportError extends Error {
  constructor(readonly kind: ExportErrorKind) {
    super(kind);
    this.name = 'ExportError';
  }
}

/** A ready export held in memory (phones: a file in the cache). */
export class ExportFile {
  constructor(public blob: Blob) {}
  get size(): number {
    return this.blob.size;
  }
}

export async function callExportData(request: ExportRequest): Promise<ExportResult> {
  const call = httpsCallable<ExportRequest, ExportResult>(functions(), 'exportData');
  try {
    return (await call(request)).data;
  } catch (error) {
    throw new ExportError(exportErrorKind(error));
  }
}

export async function downloadExport(result: ExportResult): Promise<ExportFile> {
  const url = result.url ?? (await getDownloadURL(ref(storage(), result.path)));
  return new ExportFile(await fetchBlob(url));
}

export async function rewriteText(
  file: ExportFile,
  transform: (text: string) => string,
): Promise<void> {
  // Blob.text() drops a byte-order mark, which spreadsheets need to read CSV as UTF-8.
  const bytes = new Uint8Array(await file.blob.arrayBuffer());
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  const next = transform(text);
  if (next !== text) file.blob = new Blob([next], { type: file.blob.type });
}

/** The one action on web: save the file. */
export async function shareExport(file: ExportFile, fileName: string): Promise<void> {
  downloadBlob(file.blob, fileName);
}

export async function saveExportToDevice(file: ExportFile, fileName: string): Promise<boolean> {
  downloadBlob(file.blob, fileName);
  return true;
}

export function clearExportCache(): void {}
