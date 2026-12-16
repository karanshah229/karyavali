import { httpsCallable } from '@react-native-firebase/functions';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform, Share } from 'react-native';

import type { ExportRequest, ExportResult } from '@karyavali/shared';

import { functions, storage } from '@/lib/firebase';

import { exportErrorKind, type ExportErrorKind } from '../domain/export';

/**
 * P12 Export on the phone (ux-spec 12B.13): the `exportData` callable makes the file on the
 * server; the app downloads it into the cache (kept until the sheet closes), rewrites names as
 * they appear on this phone, then shares it or saves it with the system file picker.
 */

/** The downloaded file (web keeps it in memory: export.web.ts). */
export type ExportFile = File;

export class ExportError extends Error {
  constructor(readonly kind: ExportErrorKind) {
    super(kind);
    this.name = 'ExportError';
  }
}

/** The `exportData` callable. Throws ExportError ('daily_limit' | 'expired' | 'failed'). */
export async function callExportData(request: ExportRequest): Promise<ExportResult> {
  const call = httpsCallable<ExportRequest, ExportResult>(functions(), 'exportData');
  try {
    return (await call(request)).data;
  } catch (error) {
    throw new ExportError(exportErrorKind(error));
  }
}

function exportDir(): Directory {
  const dir = new Directory(Paths.cache, 'exports');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Downloads the ready file into the cache (signed URL, else the Storage SDK by path). */
export async function downloadExport(result: ExportResult): Promise<File> {
  const file = new File(exportDir(), result.fileName.replace(/[/\\]/g, '_'));
  if (file.exists) file.delete();
  if (result.url) return File.downloadFileAsync(result.url, file, { idempotent: true });
  const { ref, writeToFile } = await import('@react-native-firebase/storage');
  await writeToFile(ref(storage(), result.path), file.uri.replace(/^file:\/\//, ''));
  return file;
}

/** Reads, transforms and rewrites a downloaded text file (names as on this phone). */
export async function rewriteText(file: File, transform: (text: string) => string): Promise<void> {
  const text = await file.text();
  const next = transform(text);
  if (next !== text) file.write(next);
}

export function mimeOfExport(fileName: string): string {
  if (fileName.endsWith('.csv')) return 'text/csv';
  if (fileName.endsWith('.zip')) return 'application/zip';
  return 'application/json';
}

/** "Share…": the system share sheet (iOS includes "Save to Files"). */
export async function shareExport(file: File, fileName: string): Promise<void> {
  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: mimeOfExport(fileName), dialogTitle: fileName });
    return;
  }
  await Share.share({ url: file.uri, message: fileName });
}

/**
 * Android "Save to device": the system folder picker (Storage Access Framework, no storage
 * permission), then a copy of the file there. Returns false when the person cancels.
 */
export async function saveExportToDevice(file: File, fileName: string): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch {
    return false;
  }
  const target = dir.createFile(fileName, mimeOfExport(fileName));
  target.write(await file.bytes());
  return true;
}

/** Deletes cached export files (the sheet closed). Best effort. */
export function clearExportCache(): void {
  try {
    const dir = new Directory(Paths.cache, 'exports');
    if (dir.exists) dir.delete();
  } catch {
    // Nothing to do: the cache is cleared by the system eventually.
  }
}
