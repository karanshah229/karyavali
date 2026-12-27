/**
 * Make a copy as a job (KD-63): `buildTaskCopy` for each task, as the app does for one.
 *
 * - The ids of the copies are made of the job and the original, so a second try finds what the
 *   first one wrote and adds only the rest: no copy is ever made twice.
 * - A copy and its subtasks are written in one transaction (parents first; only a task with more
 *   than CHUNK subtasks needs several), with their numbers. onTaskWrite then has no number to
 *   give, so many copies at once don't wait for the project's counter.
 * - onTaskWrite does the rest as for any copy: the Clones pair, History, rules. It tells the
 *   assignees nothing (`serverOrigin`): the job does, in one row per person.
 */
import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';
import { FieldValue, type DocumentData } from 'firebase-admin/firestore';
import {
  buildTaskCopy,
  COL,
  paths,
  relationDocId,
  sortColumns,
  type FieldDef,
  type Tag,
  type Task,
} from '@karyavali/shared';
import { planTaskNotifications, type NotifyEvent } from '../notify/plan';
import { taskMeta } from '../notify/triggers';
import { projectInfo } from '../tasks/integrity';
import { checkTarget, seesTask } from './rights';
import { endOrder, readItem } from './source';
import type { JobItem, JobWork } from './work';

const CHUNK = 400;

/** The id of the copy this job makes of a task. Nobody can guess it, or aim it at another task. */
export function copyId(item: Pick<JobItem, 'personId' | 'jobId' | 'projectId'>, taskId: string) {
  return createHash('sha256')
    .update([item.personId, item.jobId, item.projectId, taskId].join('/'))
    .digest('hex')
    .slice(0, 28);
}

export const copyWork: JobWork = {
  check: checkTarget,

  async run(db, item): Promise<NotifyEvent[]> {
    const { personId, projectId, toProjectId, taskId } = item;
    const { from, to, task } = await readItem(db, item);
    const options = item.copy ?? { subtasks: true, checklist: true, assignees: false };
    const below = options.subtasks
      ? (
          await db
            .collection(`${paths.project(projectId)}/${COL.tasks}`)
            .where('ancestorIds', 'array-contains', taskId)
            .get()
        ).docs.filter(
          (d) =>
            d.get('deletedAt') == null &&
            d.get('movedTo') == null &&
            seesTask(from.role, d.data(), personId),
        )
      : [];
    const { columns } = projectInfo(to.data);
    const open = sortColumns(columns).find((c) => c.category === 'open');
    const built = buildTaskCopy<unknown>(
      {
        original: {
          projectId,
          taskId,
          task: task as Task<unknown>,
          tags: (from.data.tags ?? {}) as Record<string, Tag>,
          fieldDefs: (from.data.fieldDefs ?? null) as Record<string, FieldDef<unknown>> | null,
        },
        target: {
          projectId: toProjectId,
          columns,
          tags: (to.data.tags ?? {}) as Record<string, Tag>,
          defaultCompletionMode: to.data.defaultCompletionMode === 'all' ? 'all' : 'any',
          fieldDefs: (to.data.fieldDefs ?? null) as Record<string, FieldDef<unknown>> | null,
        },
        title: String(task.title ?? ''),
        includeSubtasks: options.subtasks,
        includeChecklist: options.checklist,
        includeAssignees: options.assignees,
        subtasks: below.map((d) => ({ id: d.id, task: d.data() as Task<unknown> })),
        newId: (original) => copyId(item, original),
        actorId: personId,
        order: await endOrder(db, toProjectId, open?.id ?? ''),
      },
      FieldValue.serverTimestamp(),
    );
    const copies = [built.root, ...built.subtasks];
    // KD-94: as linkCopy does for one copy, and for its subtasks too.
    const approvers = new Map(
      [{ id: taskId, data: task }, ...below.map((d) => ({ id: d.id, data: d.data() }))]
        .filter((o) => toProjectId === projectId && typeof o.data.approver === 'string')
        .map((o) => [
          copyId(item, o.id),
          {
            approver: o.data.approver as string,
            approverBy: (o.data.approverBy ?? null) as unknown,
          },
        ]),
    );
    const ownApprover = (id: string) => approvers.get(id) ?? {};
    const project = db.doc(paths.project(toProjectId));
    const numbers = new Map<string, number>();
    for (let i = 0; i < copies.length; i += CHUNK) {
      const part = copies.slice(i, i + CHUNK);
      const refs = part.map((c) => db.doc(paths.task(toProjectId, c.id)));
      const given = await db.runTransaction(async (tx) => {
        const [counter, ...known] = await tx.getAll(project, ...refs);
        const next = counter?.get('nextNumber') as unknown;
        let number = typeof next === 'number' && Number.isInteger(next) && next >= 1 ? next : 1;
        const first = number;
        const out = part.map((c, k) => {
          const ref = refs[k];
          const there = known[k];
          if (!ref || there?.exists) return [c.id, Number(there?.get('number') ?? 0)] as const;
          tx.create(ref, { ...c.task, ...ownApprover(c.id), number, serverOrigin: 'copy_job' });
          return [c.id, number++] as const;
        });
        if (number > first) tx.update(project, { nextNumber: number });
        return out;
      });
      for (const [id, number] of given) numbers.set(id, number);
    }
    logger.debug('task copied by a job', { projectId, taskId, toProjectId, copies: copies.length });

    return copies.flatMap((c) =>
      planTaskNotifications(null, c.task as unknown as DocumentData, {
        projectId: toProjectId,
        taskId: c.id,
        actorId: personId,
        memberIds: (to.data.memberIds ?? []) as string[],
        commenterIds: [],
        columnOf: () => ({ name: null, category: null, deleted: false }),
        meta: taskMeta({ ...c.task, number: numbers.get(c.id) }, to.data),
      }),
    );
  },

  /** The original was never touched: what there is of the copy goes. */
  async undo(db, item): Promise<boolean> {
    const { projectId, toProjectId, taskId } = item;
    const id = copyId(item, taskId);
    const tasks = db.collection(`${paths.project(toProjectId)}/${COL.tasks}`);
    const root = await tasks.doc(id).get();
    if (!root.exists) return false;
    const below = await tasks.where('ancestorIds', 'array-contains', id).get();
    await db
      .doc(paths.task(projectId, taskId))
      .collection(COL.links)
      .doc(relationDocId(toProjectId, id))
      .delete();
    for (const d of [...below.docs, root]) await db.recursiveDelete(d.ref);
    logger.warn('copy undone', { projectId, taskId, toProjectId, tasks: below.size + 1 });
    return false;
  },
};
