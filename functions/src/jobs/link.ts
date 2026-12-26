/**
 * Show in another project as a job (KD-63): `buildMirror` for each task, as the app does for one.
 * onTaskWrite does the rest as for any Linked task. Its id is made of the original, so there is
 * never a second one; `bulkId` says that this job wrote it, so a second try knows its own work.
 */
import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  buildMirror,
  COL,
  mirrorDocId,
  mirrorTargetColumn,
  paths,
  type StatusCategory,
  type Task,
} from '@karyavali/shared';
import { adderCanSee } from '../mirrors/plan';
import { projectInfo } from '../tasks/integrity';
import { checkTarget } from './rights';
import { endOrder, readItem } from './source';
import { JobRefused, type JobItem, type JobWork } from './work';

const isLive = (d: DocumentData | undefined): boolean =>
  d?.kind === 'mirror' && (d.deletedAt ?? null) === null;

/** Every Linked task of this original in the target (one that followed a move has another id). */
async function liveThere(db: Firestore, item: JobItem): Promise<DocumentData[]> {
  const found = await db
    .collection(`${paths.project(item.toProjectId)}/${COL.tasks}`)
    .where('source.taskId', '==', item.taskId)
    .get();
  return found.docs
    .map((d) => d.data())
    .filter((d) => isLive(d) && (d.source as { projectId?: string }).projectId === item.projectId);
}

export const linkWork: JobWork = {
  check: checkTarget,

  async run(db, item) {
    const { personId, jobId, projectId, toProjectId, taskId } = item;
    const { from, to, task } = await readItem(db, item);
    if (projectId === toProjectId) throw new JobRefused('same_project');
    // Seeing it only through a task above it is not enough: the Linked task would stop at once.
    if (!adderCanSee(personId, task, from.data)) throw new JobRefused('no_access');
    const there = await liveThere(db, item);
    if (there.some((d) => d.bulkId === jobId)) return [];
    if (there.length > 0) throw new JobRefused('already_here');

    const { columns } = projectInfo(to.data);
    const column = mirrorTargetColumn(columns, task.statusCategory as StatusCategory);
    const source = projectInfo(from.data);
    const { id, task: linked } = buildMirror<unknown>(
      {
        holderProjectId: toProjectId,
        holderProject: { columns },
        source: { projectId, taskId },
        sourceTask: task as Task<unknown>,
        sourceProject: {
          name: from.name,
          key: from.key,
          color: (from.data.color as string | null | undefined) ?? null,
          archived: false,
          columns: source.columns,
        },
        order: await endOrder(db, toProjectId, column?.id ?? ''),
        actorId: personId,
      },
      FieldValue.serverTimestamp(),
    );
    const ref = db.doc(paths.task(toProjectId, id));
    await db.runTransaction(async (tx) => {
      // Someone may have added it meanwhile. One that was removed comes back, as from the app.
      if (isLive((await tx.get(ref)).data())) throw new JobRefused('already_here');
      tx.set(ref, { ...linked, bulkId: jobId } as DocumentData);
    });
    // As for one: nobody is told.
    return [];
  },

  /** One write: it is there or it is not. */
  async undo(db, { jobId, projectId, toProjectId, taskId }) {
    const d = (await db.doc(paths.task(toProjectId, mirrorDocId(projectId, taskId))).get()).data();
    return isLive(d) && d?.bulkId === jobId;
  },
};
