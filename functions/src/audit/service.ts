import {
  FieldValue,
  Timestamp,
  type CollectionReference,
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
  });
  return true;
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
        if (await coalesce(col, actor, d as AuditDraft, sourceMs)) continue;
        kept.push({ ...d, meta: { ...(d.meta ?? {}), sourceMs } });
      } else kept.push(d);
    }
    list = kept;
  }
  if (list.length === 0) return 0;
  const ids = auditEventIds(triggerEventId, list.length);
  const batch = db.batch();
  list.forEach((d, i) => {
    batch.set(col.doc(ids[i] as string), { ...d, ...actor, at: FieldValue.serverTimestamp() });
  });
  await batch.commit();
  return list.length;
}

/** Write History entries for a task. Deterministic ids make retries overwrite, not duplicate. */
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
