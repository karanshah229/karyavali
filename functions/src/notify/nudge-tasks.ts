/**
 * Nudging several tasks at once: "Nudge everyone" in a project (KD-49, J3 ⋯) and the selected
 * tasks of any number of projects (KD-61, bulk Nudge).
 *
 * Both plan first (`planNudge`): each task goes through the KD-39 checks again (shared
 * `nudgeTasksPlan` → `nudgeBlocker`: the caller can change its Status, it is open, live,
 * unarchived, not a Linked task, someone is left to nudge) and is left out when the caller already
 * nudged it today. Then `sendPlan` marks every task covered as nudged today in
 * `people/{caller}/nudges/{taskId}` (T3 dims its item) and gives each person ONE Inbox row
 * (`nudged_tasks`) and ONE push for all their tasks. People not on Karyavali yet are returned with
 * their tasks so the app offers WhatsApp. No History line.
 *
 * "Nudge everyone" adds: only Owners and Members (`canNudgeProject`), an unarchived project, and
 * once per project per day per person who nudges, in their time zone
 * (`people/{caller}/projectNudges/{projectId}`, claimed in a transaction before anything is sent).
 */
import { createHash } from 'node:crypto';
import {
  FieldValue,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  canNudgeProject,
  COL,
  localDayKey,
  nudgedToday,
  nudgeTasksPlan,
  resolvePrefs,
  ROLES,
  selectedNudgeEventKey,
  tasksNudgeEventKey,
  type InboxMeta,
  type NudgeRequest,
  type NudgeState,
  type NudgeTask,
  type NudgeTasksResult,
  type PlannedNudgeTask,
  type ProjectNudgeErrorCode,
  type ProjectNudgeResult,
  type ProjectNudgeState,
  type Role,
} from '@karyavali/shared';
import { approvalOf, waitingForOf } from '../approval/plan';
import type { DocData } from '../audit/diff';
import { writeTaskList } from './bulk';
import { canSeeTask, type NotifyEvent } from './plan';
import { deliver, safeId, type PushSender } from './service';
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

/** Documents per read and per transaction. */
const READ_CHUNK = 100;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type LoadedTask = PlannedNudgeTask & { data: DocData };

function toNudgeTask(snap: DocumentSnapshot, project: DocData): LoadedTask {
  const t: DocData = snap.data() ?? {};
  return {
    id: snap.id,
    data: t,
    kind: typeof t.kind === 'string' ? t.kind : null,
    assigneeIds: strings(t.assigneeIds),
    responsibleIds: strings(t.responsibleIds),
    inheritedIds: strings(t.inheritedIds),
    completion: t.completion as NudgeTask['completion'],
    statusCategory: typeof t.statusCategory === 'string' ? t.statusCategory : null,
    archived: t.archived === true,
    deletedAt: t.deletedAt ?? null,
    movedTo: t.movedTo ?? null,
    waitingFor: waitingForOf(t, approvalOf(project)),
  };
}

/** Tasks of one project to nudge about, with what is needed to check them. */
interface NudgeGroup {
  projectId: string;
  project: DocData;
  /** The caller's role in the project (null: not a member). */
  role: Role | null;
  tasks: LoadedTask[];
  /** Tasks the caller already nudged today. */
  nudgedToday: ReadonlySet<string>;
}
type Planned = { task: LoadedTask; group: NudgeGroup };
interface NudgePlan {
  /** Tasks with someone on Karyavali to nudge. */
  tasks: (Planned & { recipientIds: string[] })[];
  /** Person not on Karyavali yet → their tasks. */
  notOnApp: Map<string, Planned[]>;
}
interface NudgeContext {
  callerId: string;
  timeZone: string;
  dayKey: string;
  nowMs: number;
  sender?: PushSender;
}

const nudgeRef = (db: Firestore, callerId: string, taskId: string) =>
  db.doc(`${COL.people}/${callerId}/${COL.nudges}/${taskId}`);

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

async function getAll(
  db: Firestore,
  refs: readonly DocumentReference[],
): Promise<DocumentSnapshot[]> {
  const parts = await Promise.all(chunks(refs, READ_CHUNK).map((part) => db.getAll(...part)));
  return parts.flat();
}

/** Which of these tasks to nudge about, and whom (nothing is written). */
async function planNudge(
  db: Firestore,
  callerId: string,
  groups: readonly NudgeGroup[],
): Promise<NudgePlan> {
  // Who is on Karyavali (people docs of every assignee or approver who could be nudged).
  const candidates = new Set(
    groups.flatMap((g) => g.tasks.flatMap((t) => (t.waitingFor ? [t.waitingFor] : t.assigneeIds))),
  );
  candidates.delete(callerId);
  const people = await getAll(
    db,
    [...candidates].map((id) => db.collection(COL.people).doc(id)),
  );
  const state = new Map(people.filter((s) => s.exists).map((s) => [s.id, s.get('state')]));

  const out: NudgePlan = { tasks: [], notOnApp: new Map() };
  for (const group of groups) {
    const memberIds = strings(group.project.memberIds);
    const plan = nudgeTasksPlan({
      tasks: group.tasks,
      callerId,
      role: group.role,
      nudgedTodayTaskIds: group.nudgedToday,
      isOnApp: (id) => state.get(id) === 'active',
      // Unknown people are skipped; the rest only if they can see the task (assignees can).
      canSee: (id, t) => state.has(id) && canSeeTask(id, t.data, memberIds),
    });
    for (const { task, recipientIds } of plan.tasks) out.tasks.push({ task, group, recipientIds });
    for (const [id, tasks] of plan.notOnApp)
      for (const task of tasks) push(out.notOnApp, id, { task, group });
  }
  return out;
}

/**
 * Marks the tasks as nudged today and returns the ones this call marked: when the same tasks are
 * nudged twice at the same moment, each task goes to one of the two calls only.
 */
async function claimTasks(
  db: Firestore,
  ctx: NudgeContext,
  tasks: NudgePlan['tasks'],
): Promise<NudgePlan['tasks']> {
  const claimed: NudgePlan['tasks'] = [];
  for (const part of chunks(tasks, READ_CHUNK)) {
    const free = await db.runTransaction(async (tx) => {
      const refs = part.map(({ task }) => nudgeRef(db, ctx.callerId, task.id));
      const states = await tx.getAll(...refs);
      const open = part.filter(
        (_, i) => !nudgedToday(states[i]?.data() as NudgeState | undefined, ctx.nowMs),
      );
      for (const { task, group, recipientIds } of open)
        tx.set(nudgeRef(db, ctx.callerId, task.id), {
          projectId: group.projectId,
          taskId: task.id,
          at: FieldValue.serverTimestamp(),
          dayKey: ctx.dayKey,
          timeZone: ctx.timeZone,
          recipientIds,
          via: 'tasks',
        } satisfies NudgeState<FieldValue>);
      return open;
    });
    claimed.push(...free);
  }
  return claimed;
}

/** KD-91: the project filtered to a person's tasks does not show what waits for their approval. */
const anyToApprove = (list: readonly Planned[]) => list.some(({ task }) => !!task.waitingFor);

/** The one row for one person's tasks, of one project or several. */
function nudgeRow(
  callerId: string,
  recipientId: string,
  list: readonly Planned[],
  taskList: boolean,
): NotifyEvent {
  const { task, group } = list[0] as Planned;
  const single = list.length === 1;
  const oneProject = list.every((p) => p.group === group);
  const meta: InboxMeta = {
    ...(single
      ? taskMeta(task.data, group.project)
      : { projectName: oneProject ? ((group.project.name as string) ?? null) : null }),
    taskCount: list.length,
    ...(oneProject ? { taskOnly: !strings(group.project.memberIds).includes(recipientId) } : {}),
    ...(taskList && !single ? { taskList } : {}),
    ...(list.every(({ task }) => !!task.waitingFor) ? { toApprove: true } : {}),
  };
  return {
    type: 'nudged_tasks',
    recipientId,
    actorId: callerId,
    projectId: oneProject ? group.projectId : null,
    // One task: the row and the push open it; several: the list, or the person's tasks in the project.
    taskId: single ? task.id : null,
    meta,
  };
}

/** Claims the planned tasks, then sends one row and one push per person, however many tasks. */
async function sendPlan(
  db: Firestore,
  ctx: NudgeContext,
  plan: NudgePlan,
  opts: { eventKey(taskIds: string[]): string; taskList: boolean },
): Promise<{ nudgedIds: string[]; taskCount: number }> {
  const tasks = await claimTasks(db, ctx, plan.tasks);
  if (tasks.length === 0) return { nudgedIds: [], taskCount: 0 };
  const byPerson = new Map<string, Planned[]>();
  for (const { recipientIds, ...planned } of tasks)
    for (const id of recipientIds) push(byPerson, id, planned);
  const eventKey = opts.eventKey(tasks.map(({ task }) => task.id));

  // The list first, so the row never opens an empty one.
  const listed = (list: readonly Planned[]) => opts.taskList || anyToApprove(list);
  for (const [recipientId, list] of byPerson)
    if (list.length > 1 && listed(list))
      await writeTaskList(
        db,
        recipientId,
        safeId(eventKey),
        list.map(({ task, group }) => ({
          type: 'nudged_tasks',
          recipientId,
          actorId: ctx.callerId,
          projectId: group.projectId,
          taskId: task.id,
          meta: taskMeta(task.data, group.project),
        })),
      );
  await deliver(
    db,
    [...byPerson].map(([id, list]) => nudgeRow(ctx.callerId, id, list, listed(list))),
    { eventKey, nowMs: ctx.nowMs, ...(ctx.sender ? { sender: ctx.sender } : {}) },
  );
  return { nudgedIds: [...byPerson.keys()], taskCount: tasks.length };
}

/** The caller's day, in their own time zone. */
async function contextOf(
  db: Firestore,
  input: { callerId: string; nowMs?: number; sender?: PushSender },
): Promise<NudgeContext> {
  const prefs = await db.doc(`${COL.people}/${input.callerId}/${COL.prefs}/main`).get();
  const nowMs = input.nowMs ?? Date.now();
  const timeZone = resolvePrefs(prefs.exists ? prefs.data() : null).timeZone;
  return {
    callerId: input.callerId,
    timeZone,
    dayKey: localDayKey(nowMs, timeZone),
    nowMs,
    ...(input.sender ? { sender: input.sender } : {}),
  };
}

/** Short stable id of a set of tasks, whatever their order. */
function selectionKey(taskIds: readonly string[]): string {
  return createHash('sha256')
    .update([...taskIds].sort().join('/'))
    .digest('hex')
    .slice(0, 16);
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
  const projectRef = db.collection(COL.projects).doc(projectId);
  const [project, member, ctx] = await Promise.all([
    projectRef.get(),
    projectRef.collection(COL.members).doc(callerId).get(),
    contextOf(db, input),
  ]);
  if (!project.exists) fail('not_found');
  const data = project.data() ?? {};
  // People outside the project learn nothing about it.
  if (!strings(data.memberIds).includes(callerId)) fail('not_found');
  const role = member.exists ? roleOf(member.get('role')) : null;
  if (!canNudgeProject(role)) fail('cannot_nudge');
  if (data.archived === true) fail('project_archived');

  // Once per project per day in the caller's zone (the zone it was sent in).
  const { nowMs, dayKey, timeZone } = ctx;
  const stateRef = db.doc(`${COL.people}/${callerId}/${COL.projectNudges}/${projectId}`);
  const before = await stateRef.get();
  if (before.exists && nudgedToday(before.data() as ProjectNudgeState, nowMs))
    fail('already_nudged');

  const [open, states] = await Promise.all([
    projectRef.collection(COL.tasks).where('statusCategory', 'in', ['open', 'in_progress']).get(),
    // Tasks this person already nudged today (one by one, or an earlier nudge of several).
    db
      .collection(`${COL.people}/${callerId}/${COL.nudges}`)
      .where('projectId', '==', projectId)
      .get(),
  ]);
  const plan = await planNudge(db, callerId, [
    {
      projectId,
      project: data,
      role,
      tasks: open.docs.map((d) => toNudgeTask(d, data)),
      nudgedToday: new Set(
        states.docs.filter((d) => nudgedToday(d.data() as NudgeState, nowMs)).map((d) => d.id),
      ),
    },
  ]);
  if (plan.tasks.length === 0) fail(plan.notOnApp.size > 0 ? 'not_on_app' : 'no_tasks');

  await db.runTransaction(async (tx) => {
    const prev = await tx.get(stateRef);
    if (prev.exists && nudgedToday(prev.data() as ProjectNudgeState, nowMs)) fail('already_nudged');
    tx.set(stateRef, {
      projectId,
      at: FieldValue.serverTimestamp(),
      dayKey,
      timeZone,
      recipientIds: [...new Set(plan.tasks.flatMap((t) => t.recipientIds))],
      taskCount: plan.tasks.length,
    } satisfies ProjectNudgeState<FieldValue>);
  });
  const sent = await sendPlan(db, ctx, plan, {
    eventKey: () => tasksNudgeEventKey(projectId, callerId, dayKey),
    taskList: false,
  });
  return {
    ok: true,
    ...sent,
    notOnApp: [...plan.notOnApp].map(([personId, list]) => ({
      personId,
      taskIds: list.map(({ task }) => task.id),
    })),
  };
}

export interface NudgeTasksInput {
  callerId: string;
  tasks: readonly NudgeRequest[];
  nowMs?: number;
  sender?: PushSender;
}

/**
 * KD-61: nudge the selected tasks, of any number of projects. Who may is decided per task, as for
 * T3's Nudge (`nudgeBlocker`), so people only assigned to a task can nudge it too. Tasks that are
 * unknown, can't be seen, don't qualify, or were nudged today by the caller are left out, and
 * nothing says which. The once-per-project limit of "Nudge everyone" is neither checked nor used up.
 */
export async function nudgeTasks(db: Firestore, input: NudgeTasksInput): Promise<NudgeTasksResult> {
  const { callerId } = input;
  const idsOf = new Map<string, Set<string>>();
  for (const { projectId, taskId } of input.tasks)
    idsOf.set(projectId, (idsOf.get(projectId) ?? new Set()).add(taskId));
  const projectIds = [...idsOf.keys()];
  const projectRef = (id: string) => db.collection(COL.projects).doc(id);
  const [ctx, projects, members, tasks, states] = await Promise.all([
    contextOf(db, input),
    getAll(db, projectIds.map(projectRef)),
    getAll(
      db,
      projectIds.map((id) => projectRef(id).collection(COL.members).doc(callerId)),
    ),
    getAll(
      db,
      [...idsOf].flatMap(([id, taskIds]) =>
        [...taskIds].map((taskId) => projectRef(id).collection(COL.tasks).doc(taskId)),
      ),
    ),
    getAll(
      db,
      [...new Set(input.tasks.map((t) => t.taskId))].map((id) => nudgeRef(db, callerId, id)),
    ),
  ]);
  const nudged = new Set(
    states
      .filter((s) => nudgedToday(s.data() as NudgeState | undefined, ctx.nowMs))
      .map((s) => s.id),
  );
  const tasksOf = new Map<string, DocumentSnapshot[]>();
  for (const s of tasks) push(tasksOf, s.ref.parent.parent?.id ?? '', s);

  const groups = projects.flatMap((project, i): NudgeGroup[] => {
    const data = project.data();
    if (!data || data.archived === true) return [];
    const memberIds = strings(data.memberIds);
    const member = members[i];
    return [
      {
        projectId: project.id,
        project: data,
        role: member?.exists ? roleOf(member.get('role')) : null,
        tasks: (tasksOf.get(project.id) ?? [])
          .filter(
            (s) =>
              s.exists &&
              // As for one task: also someone assigned above it (KD-77).
              (canSeeTask(callerId, s.data() ?? {}, memberIds) ||
                strings(s.get('inheritedIds')).includes(callerId)),
          )
          .map((s) => toNudgeTask(s, data)),
        nudgedToday: nudged,
      },
    ];
  });
  const plan = await planNudge(db, callerId, groups);
  const sent = await sendPlan(db, ctx, plan, {
    eventKey: (ids) => selectedNudgeEventKey(callerId, ctx.dayKey, selectionKey(ids)),
    taskList: true,
  });
  return {
    ok: true,
    ...sent,
    notOnApp: [...plan.notOnApp].map(([personId, list]) => ({
      personId,
      tasks: list.map(({ task, group }) => ({ projectId: group.projectId, taskId: task.id })),
    })),
  };
}
