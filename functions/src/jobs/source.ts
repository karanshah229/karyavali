/** What Make a copy and Show in another project need of one task and both projects (KD-63). */
import type { DocumentData, DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import { COL, isValidOrderKey, keyBetween, paths } from '@karyavali/shared';
import { MoveError } from '../tasks/move';
import { projectsFor, requireTarget, seesTask, type ProjectFor } from './rights';
import { JobRefused, type JobItem } from './work';

const isSet = (v: unknown): boolean => v !== undefined && v !== null;

/** Both projects and the task, or why it can't be done. The same tasks as from a task's own page. */
export async function readItem(
  db: Firestore,
  { personId, projectId, toProjectId, taskId }: JobItem,
): Promise<{ from: ProjectFor; to: ProjectFor; task: DocumentData }> {
  const [projects, snap] = await Promise.all([
    projectsFor(db, personId, [...new Set([projectId, toProjectId])]),
    db.doc(paths.task(projectId, taskId)).get(),
  ]);
  const to = refusing(() => requireTarget(projects.get(toProjectId)));
  const from = projects.get(projectId);
  const task = snap.data();
  if (!from || !task) throw new JobRefused('not_found');
  if (!seesTask(from.role, task, personId)) throw new JobRefused('no_access');
  if (isSet(task.movedTo)) throw new JobRefused('moved');
  if (task.kind === 'mirror') throw new JobRefused('linked_task');
  if (isSet(task.deletedAt)) throw new JobRefused('deleted');
  if (task.archived === true) throw new JobRefused('archived');
  if (from.data.archived === true) throw new JobRefused('project_archived');
  return { from, to, task };
}

function refusing<T>(check: () => T): T {
  try {
    return check();
  } catch (err) {
    if (err instanceof MoveError) throw new JobRefused(err.code);
    throw err;
  }
}

/** After the last task of a Status. */
export async function endOrder(
  db: Firestore,
  projectId: string,
  columnId: string,
): Promise<string> {
  const last: DocumentSnapshot | undefined = (
    await db
      .collection(`${paths.project(projectId)}/${COL.tasks}`)
      .where('columnId', '==', columnId)
      .orderBy('order', 'desc')
      .limit(1)
      .get()
  ).docs[0];
  const order = last?.get('order') as unknown;
  return keyBetween(typeof order === 'string' && isValidOrderKey(order) ? order : null, null);
}
