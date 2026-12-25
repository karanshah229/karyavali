/**
 * Server jobs for bulk actions (KD-62, KD-63; contract in packages/shared/src/bulkJobs.ts).
 *
 * `startJob` writes the list of tasks in pages, then the job and its first run. Each run
 * (`runs/{n}`, a Firestore event) does tasks for some minutes, writing down each one, and then
 * creates the next run, so a long list never runs out of time. The last one sends the notifications.
 *
 * Safe to run twice:
 * - one run at a time holds a lease, longer than a function may live. An event that finds it taken
 *   fails and is delivered again later;
 * - a run starts at the first task not written down yet. When it stopped in the middle of that task,
 *   the task is done again from there, which each action has to allow (`resume`);
 * - a task that failed MAX_ATTEMPTS times, or stopped the function that often, is taken back
 *   (`undo`) and listed as failed, and the job goes on;
 * - Inbox rows have ids made of the job.
 *
 * Tasks go one by one: moving two related tasks at once could leave their relation half moved.
 */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  BULK_JOB_KEEP_MS,
  BULK_JOB_PAGE,
  COL,
  paths,
  shortTaskId,
  withoutTheirSubtasks,
  type BulkJob,
  type BulkJobAction,
  type BulkJobFailure,
  type BulkJobFailureCode,
  type BulkJobPage,
  type BulkJobTask,
  type StartBulkJobRequest,
  type StartBulkJobResult,
  type TaskSource,
} from '@karyavali/shared';
import { deliverGrouped, writeListPages } from '../notify/bulk';
import type { NotifyEvent } from '../notify/plan';
import { deliver, safeId } from '../notify/service';
import { copyWork } from './copy';
import { linkWork } from './link';
import { moveWork } from './move';
import { projectsFor, seesTask } from './rights';
import { JobRefused, type JobItem, type JobWork } from './work';

/** Longer than a run can live (the function's timeout is 540 s). */
export const JOB_LEASE_MS = 10 * 60_000;
/** After this long a run starts no further task. */
const RUN_BUDGET_MS = 4 * 60_000;
const MAX_ATTEMPTS = 3;
const READ_CHUNK = 300;

const WORK: Record<BulkJobAction, JobWork> = {
  move: moveWork,
  copy: copyWork,
  link: linkWork,
};

const id5 = (n: number) => String(n).padStart(5, '0');
const id7 = (n: number) => String(n).padStart(7, '0');
const now = () => FieldValue.serverTimestamp();

export async function startJob(
  db: Firestore,
  personId: string,
  request: StartBulkJobRequest,
): Promise<StartBulkJobResult> {
  const { jobId, action, toProjectId } = request;
  const ref = db.doc(paths.bulkJob(personId, jobId));
  // The same call again (its answer was lost): the job is there.
  const known = await ref.get();
  if (known.exists) return { jobId, total: Number(known.get('total')) };
  const wanted: TaskSource[] =
    request.action === 'move'
      ? request.taskIds.map((taskId) => ({ projectId: request.projectId, taskId }))
      : request.tasks;
  const projectIds = [...new Set(wanted.map((t) => t.projectId))];
  const { to } = await WORK[action].check(db, { personId, projectIds, toProjectId });
  await deleteOldJobs(db, personId).catch((err: unknown) => {
    logger.warn('old jobs not deleted', { personId, error: String(err) });
  });

  // A Linked task stands by itself, and so does a copy without its subtasks.
  const together = action === 'move' || (request.action === 'copy' && request.copy.subtasks);
  const tasks = await readTasks(db, personId, wanted, together);
  const one = projectIds.length === 1 ? tasks[0] : undefined;
  for (let index = 0; index * BULK_JOB_PAGE < tasks.length; index++)
    await ref
      .collection(COL.bulkJobPages)
      .doc(id5(index))
      .set({
        index,
        tasks: tasks.slice(index * BULK_JOB_PAGE, (index + 1) * BULK_JOB_PAGE),
      } satisfies BulkJobPage);
  const job: BulkJob = {
    action,
    projectId: one?.projectId ?? null,
    projectName: one?.projectName ?? null,
    ...(request.action === 'copy' ? { copy: request.copy } : {}),
    toProjectId,
    toProjectName: to,
    total: tasks.length,
    done: 0,
    failed: 0,
    state: 'running',
    createdAt: now(),
    updatedAt: now(),
    finishedAt: null,
    next: 0,
    run: 0,
    leaseUntilMs: 0,
    startedAt: -1,
    attempts: 0,
  };
  const batch = db.batch();
  batch.create(ref, job);
  batch.create(ref.collection(COL.bulkJobRuns).doc('0'), { at: now() });
  try {
    await batch.commit();
  } catch (err) {
    // The same call at the same moment was first.
    if ((err as { code?: unknown }).code !== 6) throw err;
  }
  return { jobId, total: tasks.length };
}

/** The tasks in the order they were selected, with names only where this person can see them. */
async function readTasks(
  db: Firestore,
  personId: string,
  wanted: readonly TaskSource[],
  together: boolean,
): Promise<BulkJobTask[]> {
  const unique = [...new Map(wanted.map((t) => [`${t.projectId}/${t.taskId}`, t])).values()];
  const projects = await projectsFor(db, personId, [...new Set(unique.map((t) => t.projectId))]);
  const read: (BulkJobTask & { id: string; ancestorIds: string[] })[] = [];
  for (let i = 0; i < unique.length; i += READ_CHUNK) {
    const part = unique.slice(i, i + READ_CHUNK);
    const snaps = await db.getAll(...part.map((t) => db.doc(paths.task(t.projectId, t.taskId))), {
      fieldMask: [
        'title',
        'number',
        'parentId',
        'ancestorIds',
        'assigneeIds',
        'responsibleIds',
        'inheritedIds',
      ],
    });
    for (const [n, s] of snaps.entries()) {
      const { projectId, taskId } = part[n] as TaskSource;
      const project = projects.get(projectId);
      const sees = !!project && s.exists && seesTask(project.role, s.data() ?? {}, personId);
      const parent = s.get('parentId') as unknown;
      read.push({
        id: taskId,
        projectId,
        projectName: sees ? project.name : null,
        taskId,
        title: sees ? String(s.get('title') ?? '') : '',
        shortId: sees ? shortTaskId(project.key, s.get('number') as number | null) : null,
        ancestorIds: [
          ...((s.get('ancestorIds') as string[] | undefined) ?? []),
          ...(typeof parent === 'string' ? [parent] : []),
        ],
      });
    }
  }
  const tasks = together ? withoutTheirSubtasks(read).roots : read;
  return tasks.map(({ projectId, projectName, taskId, title, shortId }) => ({
    projectId,
    projectName,
    taskId,
    title,
    shortId,
  }));
}

async function deleteOldJobs(db: Firestore, personId: string): Promise<void> {
  const old = await db
    .collection(`${paths.person(personId)}/${COL.bulkJobs}`)
    .where('createdAt', '<', Timestamp.fromMillis(Date.now() - BULK_JOB_KEEP_MS))
    .limit(50)
    .get();
  for (const d of old.docs) await db.recursiveDelete(d.ref);
}

/** Another run is at work, or stopped without a word: the event is delivered again later. */
export class JobBusy extends Error {}

type Runner = BulkJob<Timestamp>;

/** Takes the job for this run. Null: this run is over already. */
async function claim(db: Firestore, ref: DocumentReference, run: number): Promise<Runner | null> {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const job = snap.data() as Runner | undefined;
    if (!job || job.state !== 'running' || job.run !== run) return null;
    if (job.leaseUntilMs > Date.now()) throw new JobBusy('another run is at work');
    const attempts = job.startedAt === job.next ? job.attempts + 1 : 1;
    const taken = {
      leaseUntilMs: Date.now() + JOB_LEASE_MS,
      startedAt: job.next,
      attempts,
    };
    tx.update(ref, taken);
    return { ...job, ...taken };
  });
}

export async function runJob(
  db: Firestore,
  input: { personId: string; jobId: string; run: number },
  opts: { budgetMs?: number; work?: JobWork } = {},
): Promise<'over' | 'next' | 'done'> {
  const { personId, jobId, run } = input;
  const ref = db.doc(paths.bulkJob(personId, jobId));
  const job = await claim(db, ref, run);
  if (!job) return 'over';
  const work = opts.work ?? WORK[job.action];
  const until = Date.now() + (opts.budgetMs ?? RUN_BUDGET_MS);
  try {
    let page: BulkJobPage | null = null;
    let { next, done, failed } = job;
    // At least one, so a job always gets on.
    for (let first = true; next < job.total && (first || Date.now() < until); first = false) {
      const at = Math.floor(next / BULK_JOB_PAGE);
      if (page?.index !== at)
        page = (await ref.collection(COL.bulkJobPages).doc(id5(at)).get()).data() as BulkJobPage;
      const task = page.tasks[next % BULK_JOB_PAGE];
      if (!task) throw new Error(`task ${next} is missing from its page`);
      const item: JobItem = {
        personId,
        jobId,
        // Pages written by an older version have no project of their own.
        projectId: task.projectId ?? job.projectId,
        toProjectId: job.toProjectId,
        taskId: task.taskId,
        copy: job.copy,
      };
      const tries = MAX_ATTEMPTS - (first ? job.attempts - 1 : 0);
      const result = await runItem(db, work, item, tries);

      // The task and the count in one write: it is never counted twice.
      const batch = db.batch();
      if (typeof result === 'string') {
        failed++;
        batch.set(ref.collection(COL.bulkJobFailures).doc(id7(next)), {
          index: next,
          ...task,
          projectId: item.projectId,
          code: result,
        } satisfies BulkJobFailure);
      } else {
        done++;
        if (result.length)
          batch.set(ref.collection(COL.bulkParts).doc(id7(next)), { events: result });
      }
      next++;
      batch.update(ref, { next, done, failed, updatedAt: now() });
      await batch.commit();
    }

    if (next < job.total) {
      const batch = db.batch();
      batch.update(ref, { run: run + 1, leaseUntilMs: 0 });
      batch.set(ref.collection(COL.bulkJobRuns).doc(String(run + 1)), { at: now() });
      await batch.commit();
      return 'next';
    }
    await finishJob(db, ref, personId, jobId, { ...job, next, done, failed });
    return 'done';
  } catch (err) {
    // Let the next delivery of the event in at once.
    await ref.update({ leaseUntilMs: 0 }).catch(() => undefined);
    throw err;
  }
}

/** The notifications of one task, or why it could not be done. */
async function runItem(
  db: Firestore,
  work: JobWork,
  item: JobItem,
  tries: number,
): Promise<NotifyEvent[] | BulkJobFailureCode> {
  let code: BulkJobFailureCode = 'failed';
  for (let n = 1; n <= tries; n++) {
    try {
      return await work.run(db, item);
    } catch (err) {
      if (err instanceof JobRefused) {
        code = err.code;
        break;
      }
      logger.error('task of a job failed', { ...item, try: n, error: String(err) });
      if (n < tries) await new Promise((r) => setTimeout(r, 1000 * n));
    }
  }
  // Done after all, only what comes after it kept failing: the person finds it where they wanted it.
  return (await work.undo(db, item)) ? [] : code;
}

async function finishJob(
  db: Firestore,
  ref: DocumentReference,
  personId: string,
  jobId: string,
  job: Runner,
): Promise<void> {
  const parts = await ref.collection(COL.bulkParts).get();
  const events = parts.docs.flatMap((d) => (d.get('events') as NotifyEvent[] | undefined) ?? []);
  const eventKey = `job_${personId}_${jobId}`;
  if (events.length) await deliverGrouped(db, events, { eventKey, nowMs: Date.now() });

  const mine = `${eventKey}_done`;
  if (job.failed > 0) {
    const failures = await ref.collection(COL.bulkJobFailures).orderBy('index').get();
    await writeListPages(
      db,
      personId,
      safeId(mine),
      failures.docs.map((d) => {
        const { projectId, taskId, title, shortId, projectName, code } = d.data() as BulkJobFailure;
        return {
          projectId,
          taskId,
          title,
          shortId,
          projectName: projectName ?? job.projectName,
          code,
        };
      }),
    );
  }
  await deliver(
    db,
    [
      {
        type: 'bulk_job_done',
        recipientId: personId,
        actorId: null,
        projectId: job.toProjectId,
        taskId: null,
        meta: {
          jobAction: job.action,
          taskCount: job.done,
          failedCount: job.failed,
          projectName: job.toProjectName,
        },
      },
    ],
    { eventKey: mine },
  );
  await ref.update({ state: 'done', leaseUntilMs: 0, finishedAt: now(), updatedAt: now() });
  logger.info('job done', { personId, jobId, done: job.done, failed: job.failed });
  // Only the result is kept; who was told what is not needed any more.
  for (const c of [COL.bulkParts, COL.bulkJobPages, COL.bulkJobRuns])
    await db.recursiveDelete(ref.collection(c)).catch((err: unknown) => {
      logger.warn('job not tidied up', { jobId, error: String(err) });
    });
}
