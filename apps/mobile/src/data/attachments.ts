import NetInfo from '@react-native-community/netinfo';
import {
  collection,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
} from '@react-native-firebase/firestore';
import { getDownloadURL, putFile, ref as storageRef } from '@react-native-firebase/storage';

import * as C from '@karyavali/shared';
import { COL, paths, type Attachment, type TimestampLike } from '@karyavali/shared';

import { db, storage } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import {
  isTransientUploadError,
  nextOutboxState,
  useAttachmentOutbox,
  type OutboxEntry,
} from './attachment-outbox';
import { millis } from './mappers';
import { deleteOutboxFiles, restoreOutboxFiles } from './outbox-files';
import { useLiveQuery } from './subscribe';
import { commit } from './write';

import type { ListState, SyncMeta, TaskDoc } from './types';

/**
 * Attachments and cover (ux-spec 12.4.5; shared attachments.ts). Order of work per file:
 * 1. the caller prepares the file (compressed, metadata stripped, thumbnail) on the phone;
 * 2. `addAttachment` writes the doc (offline-first) and queues the upload in the outbox;
 * 3. the outbox engine uploads thumb then file once online and the doc is on the server
 *    (storage.rules read the doc), with progress; cancel / retry / remove from the tile.
 * Delete is a soft delete on the doc; the Function removes the files and clears the cover.
 */

export type AttachmentDoc = Attachment<TimestampLike> &
  SyncMeta & { id: string; createdAtMs: number | null };

export function toAttachmentDoc(
  id: string,
  data: Partial<Attachment<TimestampLike>>,
  meta: SyncMeta,
): AttachmentDoc | null {
  if (!data.uploaderId || !data.name || !data.mime || !data.storagePath) return null;
  return {
    ...(data as Attachment<TimestampLike>),
    id,
    size: data.size ?? 0,
    thumbPath: data.thumbPath ?? null,
    width: data.width ?? null,
    height: data.height ?? null,
    commentId: data.commentId ?? null,
    deletedAt: data.deletedAt ?? null,
    createdAtMs: millis(data.createdAt ?? null),
    pending: meta.pending,
    fromCache: meta.fromCache,
  };
}

const attachmentsPath = (projectId: string, taskId: string) =>
  `${paths.task(projectId, taskId)}/${COL.attachments}`;

/** Every live attachment of a task, grid order (oldest first; pending ones last). */
export function useAttachments(
  projectId: string | null | undefined,
  taskId: string | null | undefined,
): ListState<AttachmentDoc> {
  const state = useLiveQuery(
    projectId && taskId ? `attachments:${projectId}/${taskId}` : null,
    () => collection(db(), attachmentsPath(projectId as string, taskId as string)),
    (d, meta) => toAttachmentDoc(d.id, d.data() as Partial<Attachment<TimestampLike>>, meta),
  );
  return { ...state, data: C.sortAttachments(state.data) };
}

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

/** A client id for a new attachment doc (also used as the Storage folder). */
export function newAttachmentId(projectId: string, taskId: string): string {
  return doc(collection(db(), attachmentsPath(projectId, taskId))).id;
}

/** A file ready to upload (see features/tasks/data/attachment-files.ts). */
export type PreparedFile = {
  name: string;
  mime: string;
  size: number;
  /** Durable local copy. */
  uri: string;
  thumbUri: string | null;
  width: number | null;
  height: number | null;
  /** A voice note: its length (KD-87). */
  durationMs?: number;
};

/** Server acks of fresh attachment docs: the upload waits for its doc (storage rules read it). */
const docAcks = new Map<string, Promise<unknown>>();

/**
 * Writes the attachment doc and queues its upload. Returns the attachment id. `commentId` is set
 * for files added from the composer (assignees may attach only this way).
 */
export function addAttachment(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  file: PreparedFile,
  opts: {
    commentId?: string | null;
    attachmentId?: string;
    /** KD-91: this photo finishes my part of the task, once it has arrived. */
    finishes?: boolean;
  } = {},
): string {
  const pid = requirePid();
  const id = opts.attachmentId ?? newAttachmentId(task.projectId, task.id);
  const data = C.buildAttachment<unknown>(
    {
      projectId: task.projectId,
      taskId: task.id,
      attachmentId: id,
      uploaderId: pid,
      name: file.name,
      mime: file.mime,
      size: file.size,
      width: file.width,
      height: file.height,
      durationMs: file.durationMs ?? null,
      commentId: opts.commentId ?? null,
    },
    serverTimestamp(),
  );
  const batch = writeBatch(db());
  batch.set(doc(db(), paths.attachment(task.projectId, task.id, id)), data as DocumentData);
  if (opts.finishes)
    batch.update(
      doc(db(), paths.task(task.projectId, task.id)),
      C.finishWithPhoto<unknown>(pid, id, serverTimestamp()) as DocumentData,
    );
  const write = batch.commit();
  docAcks.set(id, write);
  commit(write, {
    label: opts.finishes ? 'Complete task' : 'Attach file',
    projectId: task.projectId,
    taskId: task.id,
  });
  useAttachmentOutbox.getState().add({
    id,
    projectId: task.projectId,
    taskId: task.id,
    commentId: opts.commentId ?? null,
    ...(opts.finishes ? { finishes: true } : {}),
    name: file.name,
    mime: data.mime,
    size: file.size,
    fileUri: file.uri,
    thumbUri: data.thumbPath ? file.thumbUri : null,
  });
  startAttachmentOutbox();
  kick();
  return id;
}

/** Delete (uploader or Owner): soft delete; the Function removes the files and the cover. */
export function deleteAttachment(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  attachment: Pick<AttachmentDoc, 'id' | 'deletedAt'>,
): void {
  const pid = requirePid();
  dropFromOutbox(attachment.id);
  commit(
    updateDoc(
      doc(db(), paths.attachment(task.projectId, task.id, attachment.id)),
      C.softDeleteAttachment<unknown>(attachment, pid, serverTimestamp()) as DocumentData,
    ),
    { label: 'Delete attachment', projectId: task.projectId, taskId: task.id },
  );
}

/** Set an image as the cover, or clear it (Owners and Members). */
export function setTaskCover(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  attachment: Pick<AttachmentDoc, 'id' | 'mime' | 'deletedAt'> | null,
): void {
  const pid = requirePid();
  commit(
    updateDoc(
      doc(db(), paths.task(task.projectId, task.id)),
      C.setCover<unknown>(attachment, pid, serverTimestamp()) as DocumentData,
    ),
    {
      label: attachment ? 'Set cover' : 'Remove cover',
      projectId: task.projectId,
      taskId: task.id,
    },
  );
}

// ---------- outbox engine ----------

type Running = { cancel(): void };
const running = new Map<string, Running>();
let online = true;
let started = false;
/** Files of an earlier session are being made usable again (web). */
let restoring = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function dropFromOutbox(id: string): void {
  const entry = useAttachmentOutbox.getState().entries[id];
  running.get(id)?.cancel();
  running.delete(id);
  docAcks.delete(id);
  if (!entry) return;
  useAttachmentOutbox.getState().remove(id);
  void deleteOutboxFiles(entry);
}

function codeOf(error: unknown): string {
  return typeof error === 'object' && error && 'code' in error
    ? String((error as { code: unknown }).code)
    : 'unknown';
}

/** Uploads one Storage object; resolves when done. Progress 0..1. */
function uploadObject(
  id: string,
  path: string,
  localUri: string,
  mime: string,
  uploaderId: string,
  onProgress?: (p: number) => void,
): Promise<void> {
  const task = putFile(storageRef(storage(), path), localUri, {
    contentType: mime,
    customMetadata: { uploaderId },
  });
  running.set(id, { cancel: () => void task.cancel() });
  if (onProgress)
    task.on('state_changed', (snap) => {
      if (snap.totalBytes > 0) onProgress(snap.bytesTransferred / snap.totalBytes);
    });
  return new Promise<void>((resolve, reject) => {
    task.then(
      () => resolve(),
      async (error: unknown) => {
        // Files are never overwritten, so an object that an interrupted upload already finished is
        // refused the second time: it is there, carry on.
        if (/unauthorized/.test(codeOf(error)) && (await objectExists(path))) resolve();
        else reject(error as Error);
      },
    );
  });
}

async function objectExists(path: string): Promise<boolean> {
  try {
    return !!(await getDownloadURL(storageRef(storage(), path)));
  } catch {
    return false;
  }
}

async function upload(entry: OutboxEntry): Promise<void> {
  const store = useAttachmentOutbox.getState();
  const pid = useAuthStore.getState().pid;
  if (!pid) return;
  store.patch(entry.id, { state: nextOutboxState(entry.state, 'start'), progress: 0 });
  running.set(entry.id, { cancel: () => undefined });
  try {
    const ack = docAcks.get(entry.id);
    if (ack) {
      try {
        await ack;
      } catch {
        // The doc was refused (no right to attach): nothing to upload. The write error is shown.
        dropFromOutbox(entry.id);
        return;
      }
    }
    if (entry.thumbUri)
      await uploadObject(
        entry.id,
        C.attachmentThumbPath(entry.projectId, entry.taskId, entry.id),
        entry.thumbUri,
        C.THUMB_MIME,
        pid,
      );
    await uploadObject(
      entry.id,
      C.attachmentStoragePath(entry.projectId, entry.taskId, entry.id),
      entry.fileUri,
      entry.mime,
      pid,
      (progress) => useAttachmentOutbox.getState().patch(entry.id, { progress }),
    );
    // Before it leaves the outbox: after a restart in between, the upload is found and this is said.
    if (entry.finishes)
      commit(
        updateDoc(
          doc(db(), paths.attachment(entry.projectId, entry.taskId, entry.id)),
          C.photoUploaded<unknown>(pid, serverTimestamp()) as DocumentData,
        ).catch((error: unknown) => {
          // Said already, by another tab or before a restart. Nothing of the person's is lost.
          if (codeOf(error) !== 'permission-denied') throw error;
        }),
        { label: 'Complete task', projectId: entry.projectId, taskId: entry.taskId },
      );
    running.delete(entry.id);
    docAcks.delete(entry.id);
    useAttachmentOutbox.getState().remove(entry.id);
    void deleteOutboxFiles(entry);
  } catch (error) {
    running.delete(entry.id);
    const current = useAttachmentOutbox.getState().entries[entry.id];
    if (!current) return; // cancelled or removed meanwhile
    const code = codeOf(error);
    const attempts = current.attempts + 1;
    if (isTransientUploadError(code, attempts)) {
      useAttachmentOutbox.getState().patch(entry.id, { state: 'waiting', progress: 0, attempts });
      clearTimeout(retryTimer);
      retryTimer = setTimeout(kick, Math.min(30000, 2000 * attempts));
    } else {
      console.warn(`[karyavali] attachment upload ${entry.id} failed (${code})`);
      useAttachmentOutbox
        .getState()
        .patch(entry.id, { state: nextOutboxState('uploading', 'fail'), attempts });
    }
  }
}

/** Starts every waiting upload when online. Safe to call any time. */
export function kick(): void {
  if (!online || restoring) return;
  const { entries } = useAttachmentOutbox.getState();
  for (const entry of Object.values(entries)) {
    if (entry.state !== 'waiting' || running.has(entry.id)) continue;
    void upload(entry);
  }
}

/**
 * Starts the outbox once: resumes uploads after a restart and whenever the connection returns.
 * Called by the attachments UI and on adding a file (the shell may call it at start too).
 */
export function startAttachmentOutbox(): void {
  if (started) return;
  started = true;
  NetInfo.addEventListener((state) => {
    const next = state.isConnected !== false && state.isInternetReachable !== false;
    const was = online;
    online = next;
    if (next && !was) kick();
  });
  const resume = () => {
    restoring = true;
    const { entries, patch } = useAttachmentOutbox.getState();
    void Promise.all(
      Object.values(entries).map(async (entry) => {
        const files = await restoreOutboxFiles(entry).catch(() => null);
        if (files) patch(entry.id, files);
      }),
    ).finally(() => {
      restoring = false;
      kick();
    });
  };
  if (useAttachmentOutbox.persist.hasHydrated()) resume();
  else useAttachmentOutbox.persist.onFinishHydration(resume);
}

/** Tile "Cancel upload": stops it and removes the attachment. */
export function cancelUpload(task: Pick<TaskDoc, 'projectId' | 'id'>, attachmentId: string): void {
  deleteAttachment(task, { id: attachmentId, deletedAt: null });
}

/** Tile "Try again" on a failed upload. */
export function retryUpload(attachmentId: string): void {
  const entry = useAttachmentOutbox.getState().entries[attachmentId];
  if (!entry) return;
  useAttachmentOutbox
    .getState()
    .patch(attachmentId, { state: nextOutboxState(entry.state, 'retry'), attempts: 0 });
  kick();
}

/** Sign-out: forget pending uploads and their local copies. */
export function resetAttachmentOutbox(): void {
  for (const id of Object.keys(useAttachmentOutbox.getState().entries)) dropFromOutbox(id);
  useAttachmentOutbox.getState().reset();
}

/** For tests. */
export function __setOnline(next: boolean): void {
  online = next;
}
