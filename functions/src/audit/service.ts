import {
  FieldValue,
  Timestamp,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import { COL } from '@karyavali/shared';
import { auditEventIds, type Actor, type AuditDraft } from './diff';

/** Description edits by the same person within this window share one History entry. */
export const DESCRIPTION_COALESCE_MS = 10 * 60 * 1000;

function taskAudit(db: Firestore, projectId: string, taskId: string): CollectionReference {
  return db
    .collection(COL.projects)
    .doc(projectId)
    .collection(COL.tasks)
    .doc(taskId)
    .collection(COL.audit);
}

export interface WriteOptions {
  /**
   * updatedAt (ms) of the task write that produced the drafts. Enables
   * coalescing of description autosaves: a description change by the same
   * actor within DESCRIPTION_COALESCE_MS of the previous description entry
   * updates that entry (keeps its `old`, takes the new `new`) instead of
   * adding one. Out-of-order or retried deliveries never move it backwards.
   */
  sourceMs?: number | null;
}

type Meta = Record<string, unknown>;

/** gRPC status of a `create` on a document that exists. */
const ALREADY_EXISTS = 6;

/** Merge a newer description draft into the previous entry's fields. */
export function mergeDescription(
  last: { old: unknown; meta: Meta | null },
  next: AuditDraft,
  sourceMs: number,
): { new: unknown; meta: Meta } {
  const lastMeta = last.meta ?? {};
  const nextMeta = next.meta ?? {};
  const truncated: string[] = [];
  const meta: Meta = { sourceMs, coalesced: ((lastMeta.coalesced as number) ?? 1) + 1 };
  if ((lastMeta.truncated as string[] | undefined)?.includes('old')) {
    truncated.push('old');
    meta.oldHash = lastMeta.oldHash;
  }
  if ((nextMeta.truncated as string[] | undefined)?.includes('new')) {
    truncated.push('new');
    meta.newHash = nextMeta.newHash;
  }
  if (truncated.length) meta.truncated = truncated;
  return { new: next.new, meta };
}

async function coalesce(
  col: CollectionReference,
  triggerEventId: string,
  actor: Actor,
  d: AuditDraft,
  sourceMs: number,
): Promise<boolean> {
  const snap = await col.orderBy('at', 'desc').limit(1).get();
  const lastDoc = snap.docs[0];
  if (!lastDoc) return false;
  const last = lastDoc.data();
  if (last.type !== 'field_changed' || last.field !== 'description') return false;
  if (last.actorId !== actor.actorId) return false;
  const lastMeta = (last.meta ?? {}) as Meta;
  const lastSource = typeof lastMeta.sourceMs === 'number' ? lastMeta.sourceMs : null;
  if (lastSource === null) return false;
  if (lastSource >= sourceMs) return true; // retry or stale delivery: already covered
  const at = last.at instanceof Timestamp ? last.at.toMillis() : 0;
  if (sourceMs - at > DESCRIPTION_COALESCE_MS) return false;
  const merged = mergeDescription({ old: last.old, meta: lastMeta }, d, sourceMs);
  await lastDoc.ref.update({
    new: merged.new,
    meta: merged.meta,
    at: FieldValue.serverTimestamp(),
    joinedEvents: FieldValue.arrayUnion(triggerEventId),
  });
  return true;
}

/** The same event again, after other entries: its description was joined to an earlier one. */
async function joinedBefore(col: CollectionReference, triggerEventId: string): Promise<boolean> {
  const found = await col.where('joinedEvents', 'array-contains', triggerEventId).limit(1).get();
  return !found.empty;
}

export interface AuditEntry {
  ref: DocumentReference;
  data: DocumentData;
}

function entries(
  col: CollectionReference,
  triggerEventId: string,
  actor: Actor,
  drafts: AuditDraft<string>[],
): AuditEntry[] {
  const ids = auditEventIds(triggerEventId, drafts.length);
  return drafts.map((d, i) => ({
    ref: col.doc(ids[i] as string),
    data: { ...d, ...actor, at: FieldValue.serverTimestamp() },
  }));
}

/** A task's History entries, for a caller that writes them together with the change itself. */
export function taskAuditEntries(
  db: Firestore,
  projectId: string,
  taskId: string,
  triggerEventId: string,
  actor: Actor,
  drafts: AuditDraft[],
): AuditEntry[] {
  return entries(taskAudit(db, projectId, taskId), triggerEventId, actor, drafts);
}

async function write(
  db: Firestore,
  col: CollectionReference,
  triggerEventId: string,
  actor: Actor,
  drafts: AuditDraft<string>[],
  opts: WriteOptions = {},
): Promise<number> {
  if (drafts.length === 0) return 0;
  let list = drafts;
  const sourceMs = opts.sourceMs;
  if (typeof sourceMs === 'number') {
    const kept: AuditDraft<string>[] = [];
    for (const d of drafts) {
      if (d.type === 'field_changed' && d.field === 'description') {
        if (await joinedBefore(col, triggerEventId)) continue;
        if (await coalesce(col, triggerEventId, actor, d as AuditDraft, sourceMs)) continue;
        kept.push({ ...d, meta: { ...(d.meta ?? {}), sourceMs } });
      } else kept.push(d);
    }
    list = kept;
  }
  if (list.length === 0) return 0;
  const batch = db.batch();
  for (const e of entries(col, triggerEventId, actor, list)) batch.create(e.ref, e.data);
  try {
    await batch.commit();
  } catch (err) {
    // The same event delivered again: its entries are there, with the time they first got.
    if ((err as { code?: unknown }).code !== ALREADY_EXISTS) throw err;
    return 0;
  }
  return list.length;
}

/** Write History entries for a task. Deterministic ids: a repeated event adds nothing. */
export async function writeAuditEvents(
  db: Firestore,
  projectId: string,
  taskId: string,
  triggerEventId: string,
  actor: Actor,
  drafts: AuditDraft[],
  opts: WriteOptions = {},
): Promise<number> {
  return write(db, taskAudit(db, projectId, taskId), triggerEventId, actor, drafts, opts);
}

/** Write project History entries (projects/{p}/audit: membership events). */
export async function writeProjectAuditEvents(
  db: Firestore,
  projectId: string,
  triggerEventId: string,
  actor: Actor,
  drafts: AuditDraft<string>[],
): Promise<number> {
  const col = db.collection(COL.projects).doc(projectId).collection(COL.audit);
  return write(db, col, triggerEventId, actor, drafts);
}
