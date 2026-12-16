import {
  collection,
  doc,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from '@react-native-firebase/firestore';
import * as DocumentPicker from 'expo-document-picker';

import {
  buildImportJob,
  decodeImportBytes,
  COL,
  IMPORT_LIMITS,
  importUploadPath,
  parseCsv,
  readImportFile,
  retryImportJob,
  type ImportFile,
  type ImportFileError,
  type ImportJob,
  type ImportPayload,
  type TimestampLike,
} from '@karyavali/shared';

import { millis } from '@/data/mappers';
import { useLiveDoc, useLiveQuery } from '@/data/subscribe';
import type { DocState, ListState } from '@/data/types';
import { commit } from '@/data/write';
import { readPickedBytes } from '@/lib/file-bytes';
import { db, storage } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

/**
 * Import jobs (E77): the file is read on the phone; only the reviewed payload is uploaded to
 * `imports/{pid}/{importId}.json`, then `people/{pid}/imports/{importId}` is created `queued`
 * and a Function writes the tasks. P11 and P13 follow the job doc live.
 */

export type ImportJobDoc = Omit<ImportJob<TimestampLike>, 'createdAt' | 'updatedAt'> & {
  id: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
};

function toJobDoc(id: string, d: Partial<ImportJob<TimestampLike>>): ImportJobDoc | null {
  if (typeof d.state !== 'string') return null;
  return {
    id,
    state: d.state,
    fileName: d.fileName ?? '',
    projectId: d.projectId ?? '',
    projectName: d.projectName ?? '',
    total: d.total ?? 0,
    written: d.written ?? 0,
    skipped: d.skipped ?? 0,
    problems: Array.isArray(d.problems) ? d.problems : [],
    stopCode: d.stopCode ?? null,
    createdAtMs: millis(d.createdAt ?? null),
    updatedAtMs: millis(d.updatedAt ?? null),
  };
}

const importsPath = (pid: string) => `${COL.people}/${pid}/imports`;

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

/** My newest imports (IMPORT_QUERIES.mine). */
export function useMyImports(): ListState<ImportJobDoc> {
  const pid = useAuthStore((s) => s.pid);
  return useLiveQuery(
    pid ? `imports:${pid}` : null,
    () =>
      query(collection(db(), importsPath(pid as string)), orderBy('createdAt', 'desc'), limit(5)),
    (d) => toJobDoc(d.id, d.data() as Partial<ImportJob<TimestampLike>>),
  );
}

/** One import job, live (P13 step 7). */
export function useImportJob(importId: string | null): DocState<ImportJobDoc> {
  const pid = useAuthStore((s) => s.pid);
  return useLiveDoc(
    pid && importId ? `import:${pid}/${importId}` : null,
    () => doc(db(), `${importsPath(pid as string)}/${importId as string}`),
    (d) => toJobDoc(d.id, (d.data() ?? {}) as Partial<ImportJob<TimestampLike>>),
  );
}

/** A new Firestore id, generated offline (import ids, new project ids). */
export function newDocId(path: string): string {
  return doc(collection(db(), path)).id;
}

export type PickedImport =
  | { kind: 'canceled' }
  | { kind: 'error'; fileName: string; error: ImportFileError; count?: number }
  | { kind: 'file'; fileName: string; file: ImportFile };

/** Step 1: the system document picker, then read and recognise the file on the phone. */
export async function pickImportFile(onReading: (fileName: string) => void): Promise<PickedImport> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return { kind: 'canceled' };
  const asset = res.assets[0];
  const fileName = asset.name || 'file.csv';
  if (asset.size != null && asset.size > IMPORT_LIMITS.maxBytes)
    return { kind: 'error', fileName, error: 'too_big' };
  onReading(fileName);
  try {
    const bytes = await readPickedBytes(asset);
    const read = readImportFile(bytes, fileName);
    if ('error' in read) {
      let count: number | undefined;
      if (read.error === 'too_many') {
        // Count rows for the message without the limit (cheap: the file is ≤ 5 MB).
        const decoded = decodeImportBytes(bytes);
        if (!('error' in decoded)) {
          try {
            const data = JSON.parse(decoded.text) as { projects?: { tasks?: unknown[] }[] };
            count = (data.projects ?? []).reduce((n, p) => n + (p.tasks?.length ?? 0), 0);
          } catch {
            count = Math.max(0, parseCsv(decoded.text).rows.length - 1);
          }
        }
      }
      return { kind: 'error', fileName, error: read.error, count };
    }
    return { kind: 'file', fileName, file: read };
  } catch {
    return { kind: 'error', fileName, error: 'encoding' };
  }
}

/**
 * "Import {n} tasks": uploads the payload, then creates the job doc. Needs a connection (the
 * caller checks). Throws when the upload fails.
 */
export async function startImport(
  importId: string,
  payload: ImportPayload,
  projectName: string,
): Promise<void> {
  const pid = requirePid();
  const { ref, uploadString } = await import('@react-native-firebase/storage');
  await uploadString(
    ref(storage(), importUploadPath(pid, importId)),
    JSON.stringify(payload),
    'raw',
    {
      contentType: 'application/json',
    },
  );
  await setDoc(
    doc(db(), `${importsPath(pid)}/${importId}`),
    buildImportJob(payload, projectName, serverTimestamp()),
  );
}

/** "Try again" on a stopped import (continues where it stopped, never duplicates). */
export function retryImport(importId: string): void {
  const pid = requirePid();
  commit(
    updateDoc(doc(db(), `${importsPath(pid)}/${importId}`), retryImportJob(serverTimestamp())),
    {
      label: 'Import',
    },
  );
}
