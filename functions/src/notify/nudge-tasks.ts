/**
 * KD-49: nudge several tasks of one project at once, and "Nudge everyone" (J3 ⋯) on top of it.
 *
 * The core (`nudgeTasks`) takes the tasks to nudge ("Nudge everyone" passes every open task of the
 * project; `nudgeSelectedTasks` the ids it was given, for KD-48 bulk Nudge). Each task goes through
 * the KD-39 checks again (shared `nudgeTasksPlan` → `nudgeBlocker`: the caller can change its
 * Status, it is open, live, unarchived, not a Linked task, someone is left to nudge) and is skipped
 * when the caller already nudged it today. Each person reached gets ONE Inbox row
 * (`nudged_tasks`) and ONE push for all their tasks, and every task covered is recorded as nudged
 * today in `people/{caller}/nudges/{taskId}` (so the T3 item dims "Nudged today"). People not on
 * Karyavali yet are returned with their tasks so the app offers WhatsApp. No History line.
 *
 * "Nudge everyone" (`nudgeProject`) adds: only Owners and Members (`canNudgeProject`), an
 * unarchived project, and once per project per day per person who nudges, in their time zone
 * (`people/{caller}/projectNudges/{projectId}`, claimed in a transaction before anything is sent).
 */
import { createHash } from 'node:crypto';
import { FieldValue, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import {
  canNudgeProject,
  COL,
  localDayKey,
  nudgedToday,
  nudgeTasksPlan,
  resolvePrefs,
  ROLES,
  tasksNudgeEventKey,
  type InboxMeta,
  type NudgeState,
  type NudgeTask,
  type PlannedNudgeTask,
  type ProjectNudgeErrorCode,
  type ProjectNudgeResult,
  type ProjectNudgeState,
  type Role,
} from '@karyavali/shared';
import type { DocData } from '../audit/diff';
import { canSeeTask, type NotifyEvent } from './plan';
import { deliver, type PushSender } from './service';
import { taskMeta } from './triggers';

export class ProjectNudgeError extends Error {
  constructor(
    readonly code: ProjectNudgeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const MESSAGES: Record<ProjectNudgeErrorCode, string> = {
  not_found: 'Project not found',
  cannot_nudge: 'Only Owners and Members can nudge everyone',
  project_archived: 'The project is archived',
  no_tasks: 'No open tasks with someone to nudge',
  not_on_app: "The people to nudge aren't on Karyavali yet",
  already_nudged: 'Already nudged everyone today',
};

function fail(code: ProjectNudgeErrorCode): never {
  throw new ProjectNudgeError(code, MESSAGES[code]);
}

function roleOf(v: unknown): Role | null {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v) ? (v as Role) : null;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
}

/** Firestore `getAll` and batch sizes for large projects. */
const READ_CHUNK = 100;
const WRITE_CHUNK = 400;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type LoadedTask = PlannedNudgeTask & { data: DocData };

function toNudgeTask(snap: DocumentSnapshot): LoadedTask {
  const t: DocData = snap.data() ?? {};
  return {
    id: snap.id,
    data: t,
    kind: typeof t.kind === 'string' ? t.kind : null,
    assigneeIds: strings(t.assigneeIds),
    responsibleIds: strings(t.responsibleIds),
    completion: t.completion as NudgeTask['completion'],
    statusCategory: typeof t.statusCategory === 'string' ? t.statusCategory : null,
    archived: t.archived === true,
    deletedAt: t.deletedAt ?? null,
    movedTo: t.movedTo ?? null,
  };
}

export interface NudgeTasksContext {
  callerId: string;
  projectId: string;
  project: DocData;
  /** The caller's role in the project (null: not a member). */
  role: Role | null;
  timeZone: string;
  dayKey: string;
  nowMs: number;
  sender?: PushSender;
  /**
   * Inbox row id of this nudge. Default: project, caller, day and the tasks it covers, so two
   * nudges of different tasks the same day both arrive and a repeat of one doesn't.
   */
  eventKey?: string;
  /**
   * Runs after the plan is known and before anything is written or sent (e.g. claim the
   * once-a-day project limit); throwing stops the nudge.
   */
  claim?(plan: { recipientIds: string[]; taskCount: number }): Promise<void>;
}

/** Short stable id of a set of tasks, whatever their order. */
function selectionKey(taskIds: readonly string[]): string {
  return createHash('sha256')
    .update([...taskIds].sort().join('/'))
    .digest('hex')
    .slice(0, 16);
}

/** The core: nudge these tasks (snapshots of this project's tasks). */
export async function nudgeTasks(
  db: Firestore,
  ctx: NudgeTasksContext,
  taskSnaps: readonly DocumentSnapshot[],
): Promise<ProjectNudgeResult> {
  const { callerId, projectId, project } = ctx;
  const memberIds = strings(project.memberIds);
  const tasks = taskSnaps.filter((s) => s.exists).map(toNudgeTask);

  // Tasks this person already nudged today (one by one, or an earlier nudge of several).
  const states = await db
    .collection(COL.people)
    .doc(callerId)
    .collection(COL.nudges)
    .where('projectId', '==', projectId)
    .get();
  const nudgedTodayTaskIds = new Set(
    states.docs.filter((d) => nudgedToday(d.data() as NudgeState, ctx.nowMs)).map((d) => d.id),
  );

  // Who is on Karyavali (people docs of every assignee who could be nudged).
  const candidates = [
    ...new Set(tasks.flatMap((t) => t.assigneeIds).filter((id) => id !== callerId)),
  ];
  const state = new Map<string, string | null>();
  for (const part of chunks(candidates, READ_CHUNK)) {
    const snaps = await db.getAll(...part.map((id) => db.collection(COL.people).doc(id)));
    for (const s of snaps) if (s.exists) state.set(s.id, (s.get('state') as string) ?? null);
  }

  const plan = nudgeTasksPlan({
    tasks,
    callerId,
    role: ctx.role,
    nudgedTodayTaskIds,
    isOnApp: (id) => state.get(id) === 'active',
    // Unknown people are skipped; the rest only if they can see the task (assignees can).
    canSee: (id, t) => state.has(id) && canSeeTask(id, t.data, memberIds),
  });
  const notOnApp = [...plan.notOnApp].map(([personId, ts]) => ({
    personId,
    taskIds: ts.map((t) => t.id),
  }));
  if (plan.tasks.length === 0) fail(notOnApp.length > 0 ? 'not_on_app' : 'no_tasks');

  const recipientIds = [...plan.recipients.keys()];
  await ctx.claim?.({ recipientIds, taskCount: plan.tasks.length });

  // Each task covered counts as nudged today (T3 dims its item; no second nudge of it today).
  for (const part of chunks(plan.tasks, WRITE_CHUNK)) {
    const batch = db.batch();
    for (const { task, recipientIds: ids } of part)
      batch.set(db.doc(`${COL.people}/${callerId}/${COL.nudges}/${task.id}`), {
        projectId,
        taskId: task.id,
        at: FieldValue.serverTimestamp(),
        dayKey: ctx.dayKey,
        timeZone: ctx.timeZone,
        recipientIds: ids,
        via: 'tasks',
      } satisfies NudgeState<FieldValue>);
    await batch.commit();
  }

  // One row and one push per person, however many tasks.
  const events: NotifyEvent[] = [...plan.recipients].map(([recipientId, ts]) => {
    const only = ts.length === 1 ? ts[0] : undefined;
    const meta: InboxMeta = {
      ...(only ? taskMeta(only.data, project) : { projectName: (project.name as string) ?? null }),
      taskCount: ts.length,
      taskOnly: !memberIds.includes(recipientId),
    };
    return {
      type: 'nudged_tasks',
      recipientId,
      actorId: callerId,
      projectId,
      // One task: the row and the push open it; several: the person's tasks in the project.
      taskId: only?.id ?? null,
      meta,
    };
  });
  await deliver(db, events, {
    eventKey:
      ctx.eventKey ??
      tasksNudgeEventKey(
        projectId,
        callerId,
        ctx.dayKey,
        selectionKey(plan.tasks.map(({ task }) => task.id)),
      ),
    nowMs: ctx.nowMs,
    ...(ctx.sender ? { sender: ctx.sender } : {}),
  });
  return { ok: true, nudgedIds: recipientIds, taskCount: plan.tasks.length, notOnApp };
}

export interface NudgeProjectInput {
  callerId: string;
  projectId: string;
  nowMs?: number;
  sender?: PushSender;
}

/** "Nudge everyone" (J3 ⋯): every qualifying open task, once per project per day. */
export async function nudgeProject(
  db: Firestore,
  input: NudgeProjectInput,
): Promise<ProjectNudgeResult> {
  const { callerId, projectId } = input;
  const nowMs = input.nowMs ?? Date.now();
  const projectRef = db.collection(COL.projects).doc(projectId);
  const [project, member, prefs] = await Promise.all([
    projectRef.get(),
    projectRef.collection(COL.members).doc(callerId).get(),
    db.doc(`${COL.people}/${callerId}/${COL.prefs}/main`).get(),
  ]);
  if (!project.exists) fail('not_found');
  const data = project.data() ?? {};
  // People outside the project learn nothing about it.
  if (!strings(data.memberIds).includes(callerId)) fail('not_found');
  const role = member.exists ? roleOf(member.get('role')) : null;
  if (!canNudgeProject(role)) fail('cannot_nudge');
  if (data.archived === true) fail('project_archived');

  // Once per project per day in the caller's zone (the zone it was sent in).
  const timeZone = resolvePrefs(prefs.exists ? prefs.data() : null).timeZone;
  const dayKey = localDayKey(nowMs, timeZone);
  const stateRef = db.doc(`${COL.people}/${callerId}/${COL.projectNudges}/${projectId}`);
  const before = await stateRef.get();
  if (before.exists && nudgedToday(before.data() as ProjectNudgeState, nowMs))
    fail('already_nudged');

  const open = await projectRef
    .collection(COL.tasks)
    .where('statusCategory', 'in', ['open', 'in_progress'])
    .get();

  return nudgeTasks(
    db,
    {
      callerId,
      projectId,
      project: data,
      role,
      timeZone,
      dayKey,
      nowMs,
      eventKey: tasksNudgeEventKey(projectId, callerId, dayKey),
      ...(input.sender ? { sender: input.sender } : {}),
      claim: async ({ recipientIds, taskCount }) => {
        await db.runTransaction(async (tx) => {
          const prev = await tx.get(stateRef);
          if (prev.exists && nudgedToday(prev.data() as ProjectNudgeState, nowMs))
            fail('already_nudged');
          tx.set(stateRef, {
            projectId,
            at: FieldValue.serverTimestamp(),
            dayKey,
            timeZone,
            recipientIds,
            taskCount,
          } satisfies ProjectNudgeState<FieldValue>);
        });
      },
    },
    open.docs,
  );
}

export interface NudgeSelectedTasksInput extends NudgeProjectInput {
  taskIds: readonly string[];
}

/**
 * Nudge only these tasks of the project (KD-48 bulk Nudge). Who may is decided per task, as for
 * T3's Nudge (`nudgeBlocker`), so people only assigned to a task can nudge it too; tasks that
 * don't qualify, are unknown or were nudged today by the caller are skipped (`no_tasks` when none
 * is left). The once-per-project limit of "Nudge everyone" is neither checked nor used up.
 */
export async function nudgeSelectedTasks(
  db: Firestore,
  input: NudgeSelectedTasksInput,
): Promise<ProjectNudgeResult> {
  const { callerId, projectId } = input;
  const nowMs = input.nowMs ?? Date.now();
  const projectRef = db.collection(COL.projects).doc(projectId);
  const ids = [...new Set(input.taskIds)];
  if (ids.length === 0) fail('no_tasks');
  const [project, member, prefs, snaps] = await Promise.all([
    projectRef.get(),
    projectRef.collection(COL.members).doc(callerId).get(),
    db.doc(`${COL.people}/${callerId}/${COL.prefs}/main`).get(),
    db.getAll(...ids.map((id) => projectRef.collection(COL.tasks).doc(id))),
  ]);
  if (!project.exists) fail('not_found');
  const data = project.data() ?? {};
  // Someone who can see none of these tasks learns nothing about them or the project.
  const memberIds = strings(data.memberIds);
  const visible = snaps.filter((s) => s.exists && canSeeTask(callerId, s.data() ?? {}, memberIds));
  if (visible.length === 0) fail('not_found');
  if (data.archived === true) fail('project_archived');

  const timeZone = resolvePrefs(prefs.exists ? prefs.data() : null).timeZone;
  return nudgeTasks(
    db,
    {
      callerId,
      projectId,
      project: data,
      role: member.exists ? roleOf(member.get('role')) : null,
      timeZone,
      dayKey: localDayKey(nowMs, timeZone),
      nowMs,
      ...(input.sender ? { sender: input.sender } : {}),
    },
    visible,
  );
}
