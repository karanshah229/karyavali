/**
 * Make a copy (M3, ux-spec 12A.8, E51): a new task with `copyOf` gets the
 * Clones pair (`clones` on the copy, `cloned_by` on the original), written
 * server-side in one batch so onRelationWrite sees both sides already
 * matching and records nothing; History is one entry per task
 * ("created this as a copy of {ID}" / "made a copy: {ID}").
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { COL, relationDocId, type TaskSource } from '@karyavali/shared';
import type { DocData } from '../audit/diff';
import { writeAuditEvents } from '../audit/service';
import { APPROVER_CARRIED } from '../approval/plan';
import { taskNaming } from '../collab/service';
import { bulkStamp } from './service';

/** gRPC status of a `create` on a document that exists. */
const ALREADY_EXISTS = 6;

export async function linkCopy(
  db: Firestore,
  input: {
    eventId: string;
    copy: TaskSource;
    copyData: DocData;
    actorId: string | null;
  },
): Promise<boolean> {
  const original = input.copyData.copyOf as TaskSource | null | undefined;
  if (!original || typeof original.projectId !== 'string' || typeof original.taskId !== 'string')
    return false;
  if (original.projectId === input.copy.projectId && original.taskId === input.copy.taskId)
    return false;
  const [orig, copy] = await Promise.all([taskNaming(db, original), taskNaming(db, input.copy)]);
  // The copy can be gone already (a job took it back, KD-63).
  if (!orig.exists || !copy.exists) return false;
  const tasks = (p: string) => db.collection(COL.projects).doc(p).collection(COL.tasks);
  const now = FieldValue.serverTimestamp();
  const base = {
    createdBy: input.actorId,
    createdAt: now,
    deletedAt: null,
    updatedAt: now,
    lastModifiedBy: input.actorId,
  };
  // `create`: when the event comes again, a relation that was removed since stays removed.
  const batch = db.batch();
  // KD-94: it keeps the original's own choice of approver. The app can't write that, as only some
  // people may choose. Another project has its own people and its own approver. Subtasks of the copy
  // don't say what they were copied from, so they follow the project.
  if (original.projectId === input.copy.projectId && input.copyData.approver == null) {
    const { approver, approverBy } =
      (await tasks(original.projectId).doc(original.taskId).get()).data() ?? {};
    if (typeof approver === 'string')
      batch.update(tasks(input.copy.projectId).doc(input.copy.taskId), {
        approver,
        approverBy: (approverBy ?? null) as unknown,
        serverWrite: bulkStamp(APPROVER_CARRIED, input.eventId),
      });
  }
  batch.create(
    tasks(input.copy.projectId)
      .doc(input.copy.taskId)
      .collection(COL.links)
      .doc(relationDocId(original.projectId, original.taskId)),
    { type: 'clones', otherProjectId: original.projectId, otherTaskId: original.taskId, ...base },
  );
  batch.create(
    tasks(original.projectId)
      .doc(original.taskId)
      .collection(COL.links)
      .doc(relationDocId(input.copy.projectId, input.copy.taskId)),
    {
      type: 'cloned_by',
      otherProjectId: input.copy.projectId,
      otherTaskId: input.copy.taskId,
      ...base,
    },
  );
  try {
    await batch.commit();
  } catch (err) {
    if ((err as { code?: unknown }).code !== ALREADY_EXISTS) throw err;
  }
  const actor = { actorId: input.actorId, actorKind: input.actorId ? 'user' : 'system' } as const;
  await writeAuditEvents(
    db,
    input.copy.projectId,
    input.copy.taskId,
    `${input.eventId}_copy`,
    actor,
    [
      {
        type: 'copied_from',
        field: 'links',
        old: null,
        new: original.taskId,
        meta: {
          otherProjectId: original.projectId,
          otherTaskId: original.taskId,
          otherTitle: orig.title,
          otherShortId: orig.shortId,
        },
      },
    ],
  );
  await writeAuditEvents(
    db,
    original.projectId,
    original.taskId,
    `${input.eventId}_copied`,
    actor,
    [
      {
        type: 'copy_made',
        field: 'links',
        old: null,
        new: input.copy.taskId,
        meta: {
          otherProjectId: input.copy.projectId,
          otherTaskId: input.copy.taskId,
          otherTitle: copy.title,
          otherShortId: copy.shortId,
        },
      },
    ],
  );
  return true;
}
