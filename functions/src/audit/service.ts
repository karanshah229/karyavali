import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { COL } from '@karyavali/shared';
import { auditEventIds, type Actor, type AuditDraft } from './diff';

/** Write History entries for a task. Deterministic ids make retries overwrite, not duplicate. */
export async function writeAuditEvents(
  db: Firestore,
  projectId: string,
  taskId: string,
  triggerEventId: string,
  actor: Actor,
  drafts: AuditDraft[],
): Promise<number> {
  if (drafts.length === 0) return 0;
  const col = db
    .collection(COL.projects)
    .doc(projectId)
    .collection(COL.tasks)
    .doc(taskId)
    .collection(COL.audit);
  const ids = auditEventIds(triggerEventId, drafts.length);
  const batch = db.batch();
  drafts.forEach((d, i) => {
    batch.set(col.doc(ids[i] as string), { ...d, ...actor, at: FieldValue.serverTimestamp() });
  });
  await batch.commit();
  return drafts.length;
}
