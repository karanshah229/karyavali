/**
 * Attachments and cover (B18, B20; ux-spec 12.4.5, 12.9; data-model E17, E30;
 * decisions-log 2026-12-05: Firebase Storage, rules mirror task access,
 * 10 MB per file, images compressed on the phone, no video; KD-87: voice notes).
 *
 * Order of writes (the Storage rules require the doc first):
 * 1. Compress the image on the phone (long edge 1600, JPEG 0.75 or less, metadata
 *    stripped: KD-87, apps/mobile features/media-edit) and make a 512 px JPEG thumbnail.
 * 2. Create `projects/{p}/tasks/{t}/attachments/{id}` with `buildAttachment`
 *    (works offline; the tile shows "Waiting to upload").
 * 3. Upload the file to `attachmentStoragePath(...)` and the thumbnail to
 *    `attachmentThumbPath(...)` with `contentType` = the doc's `mime` (thumb:
 *    image/jpeg) and `customMetadata: { uploaderId }`. Storage allows it only
 *    while the doc exists, is live, names the caller as uploader and matches
 *    the size and type.
 * 4. Delete = `softDeleteAttachment` on the doc (uploader or Owner); the
 *    Function removes the Storage objects and clears the cover if it was it.
 *
 * Who may attach (firestore.rules): Owners and Members on a live task;
 * assignees (any role or task-only) only with `commentId` set (the composer
 * paperclip), or with the photo that finishes their part (KD-91, photos.ts). onAttachmentWrite writes History ("attached {file}", "removed
 * the attachment {file}"); attachments outside a comment are never notified.
 */
import { serverTimeOr, stampPatch, type Patch, type ServerTimeMarker } from './contracts';
import type { PersonId } from './types';
import { ContractError } from './validation';

/** 10 MB per file (decisions-log). */
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
/** Thumbnails are 512 px JPEGs made on the phone; capped at 1 MB. */
export const THUMB_MAX_BYTES = 1024 * 1024;
export const THUMB_MAX_EDGE = 512;
/** Images are compressed to this long edge before upload (KD-87; files from before keep 2048). */
export const IMAGE_MAX_EDGE = 1600;
export const IMAGE_JPEG_QUALITY = 0.75;
export const ATTACHMENT_NAME_MAX = 200;
/** Files per comment (E17). */
export const MAX_COMMENT_ATTACHMENTS = 4;
/** "Choose photos" picks up to this many at once. */
export const MAX_PHOTOS_PER_PICK = 10;
export const THUMB_MIME = 'image/jpeg';
/** KD-87: a voice note is at most 5 minutes (firestore.rules has the same number). */
export const VOICE_MAX_MS = 5 * 60 * 1000;

const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/;

/** Videos can't be attached in v1. */
export function isVideoMime(mime: string): boolean {
  return mime.toLowerCase().startsWith('video/');
}

export function isImageMime(mime: string): boolean {
  return mime.toLowerCase().startsWith('image/');
}

export function isAudioMime(mime: string): boolean {
  return mime.toLowerCase().startsWith('audio/');
}

/**
 * Recorded in the app (KD-87), so it plays in place. A sound file that was chosen as a file has no
 * length saved with it and stays a file.
 */
export function isVoiceNote(a: { mime: string; durationMs?: number | null }): boolean {
  return isAudioMime(a.mime) && typeof a.durationMs === 'number' && a.durationMs > 0;
}

export type AttachmentRejection = 'too_big' | 'video' | 'invalid_type' | 'invalid_name' | 'empty';

/** Why a picked file can't be attached ("{name} is over 10 MB.", "Videos can't be attached."), or null. */
export function attachmentRejection(file: {
  name: string;
  mime: string;
  size: number;
}): AttachmentRejection | null {
  const mime = file.mime.toLowerCase();
  if (isVideoMime(mime)) return 'video';
  if (!MIME.test(mime)) return 'invalid_type';
  if (!file.name || file.name.length > ATTACHMENT_NAME_MAX || file.name.includes('/'))
    return 'invalid_name';
  if (!Number.isInteger(file.size) || file.size <= 0) return 'empty';
  if (file.size > ATTACHMENT_MAX_BYTES) return 'too_big';
  return null;
}

/** Storage path of the file (one object per attachment, shared by comment and grid). */
export function attachmentStoragePath(projectId: string, taskId: string, attachmentId: string) {
  return `attachments/${projectId}/${taskId}/${attachmentId}/file`;
}

/** Storage path of an image's thumbnail. */
export function attachmentThumbPath(projectId: string, taskId: string, attachmentId: string) {
  return `attachments/${projectId}/${taskId}/${attachmentId}/thumb`;
}

/** projects/{p}/tasks/{t}/attachments/{attachmentId} */
export interface Attachment<TS = unknown> {
  uploaderId: PersonId;
  name: string;
  mime: string;
  /** Bytes of the uploaded file (after compression). */
  size: number;
  storagePath: string;
  /** Images only; null for files. */
  thumbPath: string | null;
  width: number | null;
  height: number | null;
  /** KD-87: voice notes only, their length. Absent on everything else. */
  durationMs?: number;
  /** Set when attached from the comment composer (E17). */
  commentId: string | null;
  /** KD-91: set by the uploader's app after the upload of a photo that finishes a task. */
  uploadedAt?: TS;
  createdAt: TS;
  deletedAt: TS | null;
  updatedAt: TS;
  lastModifiedBy: PersonId;
}

export interface NewAttachmentInput {
  projectId: string;
  taskId: string;
  attachmentId: string;
  uploaderId: PersonId;
  name: string;
  mime: string;
  size: number;
  /** Images: pixel size after compression (a thumbnail is uploaded too). */
  width?: number | null;
  height?: number | null;
  /** Voice notes: length of the recording. */
  durationMs?: number | null;
  commentId?: string | null;
}

export function buildAttachment<TS = ServerTimeMarker>(
  input: NewAttachmentInput,
  now?: TS,
): Attachment<TS> {
  if (!input.uploaderId) throw new ContractError('required', 'uploaderId');
  if (!input.attachmentId || input.attachmentId.includes('/'))
    throw new ContractError('invalid', 'attachmentId');
  const rejection = attachmentRejection(input);
  if (rejection) throw new ContractError(rejection === 'too_big' ? 'too_long' : 'invalid', 'file');
  const mime = input.mime.toLowerCase();
  const image = isImageMime(mime);
  const dim = (v: number | null | undefined) =>
    image && typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null;
  const length =
    isAudioMime(mime) && typeof input.durationMs === 'number' && input.durationMs > 0
      ? Math.min(VOICE_MAX_MS, Math.max(1, Math.round(input.durationMs)))
      : null;
  const t = serverTimeOr(now);
  return {
    uploaderId: input.uploaderId,
    name: input.name,
    mime,
    size: input.size,
    storagePath: attachmentStoragePath(input.projectId, input.taskId, input.attachmentId),
    thumbPath: image
      ? attachmentThumbPath(input.projectId, input.taskId, input.attachmentId)
      : null,
    width: dim(input.width),
    height: dim(input.height),
    ...(length ? { durationMs: length } : {}),
    commentId: input.commentId ?? null,
    createdAt: t,
    deletedAt: null,
    updatedAt: t,
    lastModifiedBy: input.uploaderId,
  };
}

/** Delete (uploader or Owner): soft delete; the Function removes the files. */
export function softDeleteAttachment<TS = ServerTimeMarker>(
  attachment: Pick<Attachment, 'deletedAt'>,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (attachment.deletedAt != null) throw new ContractError('deleted', 'deletedAt');
  const t = serverTimeOr(now);
  return stampPatch(actorId, t, { deletedAt: t });
}

/** May this person delete it? The uploader or the project Owner (12.4.5). */
export function canDeleteAttachment(
  attachment: Pick<Attachment, 'uploaderId' | 'deletedAt'>,
  me: PersonId,
  myRole: 'owner' | 'member' | 'viewer' | null,
): boolean {
  return attachment.deletedAt == null && (attachment.uploaderId === me || myRole === 'owner');
}

/** Set an image as the task's cover, or clear it (Owners and Members; a task update). */
export function setCover<TS = ServerTimeMarker>(
  attachment: (Pick<Attachment, 'mime' | 'deletedAt'> & { id: string }) | null,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (attachment) {
    if (attachment.deletedAt != null) throw new ContractError('deleted', 'deletedAt');
    if (!isImageMime(attachment.mime)) throw new ContractError('invalid', 'coverAttachmentId');
  }
  return stampPatch(actorId, serverTimeOr(now), { coverAttachmentId: attachment?.id ?? null });
}

/** Grid order: images and files together, oldest first (12.4.5 shows the first 6). */
export function sortAttachments<A extends { createdAtMs: number | null; deletedAt?: unknown }>(
  list: readonly A[],
): A[] {
  return list
    .filter((a) => a.deletedAt == null)
    .sort(
      (a, b) =>
        (a.createdAtMs ?? Number.MAX_SAFE_INTEGER) - (b.createdAtMs ?? Number.MAX_SAFE_INTEGER),
    );
}

/** "2.4 MB" / "830 KB" / "12 B" for a file tile. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
