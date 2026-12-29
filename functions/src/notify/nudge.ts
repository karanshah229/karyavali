/**
 * KD-39 Nudge (T3 ⋯ "Nudge"): anyone who can change an open task's Status reminds its assignees to
 * finish it, members of the project or not. Every rule is checked here, not only in the app: the
 * caller can change the task's Status (12.1; firestore.rules: their project role is Owner or
 * Member, `canEdit`, or they are one of the task's assignees, `isTaskPerson`, whatever their role
 * and whether or not they are a member), the
 * task is a live, open (not done), unarchived task (not a Linked task) in an unarchived project,
 * and the caller has not nudged it yet today in their time zone. Then each assignee other than
 * the caller who is on Karyavali, can see the task and has not done their part gets an Inbox row
 * "{actor} nudged you: {task}" and a push on the Reminders switch. Assignees not on Karyavali yet
 * are returned so the app can offer the WhatsApp message instead. Two people may each nudge the
 * same task on the same day (the limit is per person who nudges).
 *
 * KD-91: when the task waits for approval, nobody has work left on it, so its approver is nudged
 * instead ("{actor} nudged you to approve {task}"), with the same rules and the same limit.
 *
 * Recipients (decision #7 read for a nudge): only assignees, or the approver. The creator, commenters and the
 * people who added a Linked task of this task are not told (a nudge is a direct reminder, not a
 * change of the task), and Linked tasks can't be nudged (they have no assignees).
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  localDayKey,
  nudgeBlocker,
  nudgedToday,
  nudgeEventKey,
  nudgeTargets,
  resolvePrefs,
  ROLES,
  type NudgeErrorCode,
  type NudgeResult,
  type NudgeState,
  type NudgeTask,
  type Role,
} from '@karyavali/shared';
import { approvalOf, waitingForOf } from '../approval/plan';
import type { DocData } from '../audit/diff';
import { canSeeTask, type NotifyEvent } from './plan';
import { deliver, type PushSender } from './service';
import { taskMeta } from './triggers';

export class NudgeError extends Error {
  constructor(
    readonly code: NudgeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const MESSAGES: Record<NudgeErrorCode, string> = {
  not_found: 'Task not found',
  cannot_nudge: "Only people who can change this task's Status can nudge",
  linked_task: "A Linked task can't be nudged",
  not_open: 'Only open tasks can be nudged',
  project_archived: 'The project is archived',
  no_assignees: 'Nobody to nudge',
  not_on_app: "The assignees aren't on Karyavali yet",
  already_nudged: 'Already nudged today',
};

function fail(code: NudgeErrorCode): never {
  throw new NudgeError(code, MESSAGES[code]);
}

function roleOf(v: unknown): Role | null {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v) ? (v as Role) : null;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
}

export interface NudgeInput {
  callerId: string;
  projectId: string;
  taskId: string;
  nowMs?: number;
  sender?: PushSender;
}

export async function nudgeTask(db: Firestore, input: NudgeInput): Promise<NudgeResult> {
  const { callerId, projectId, taskId } = input;
  const nowMs = input.nowMs ?? Date.now();
  const projectRef = db.collection(COL.projects).doc(projectId);
  const [project, taskSnap, member] = await Promise.all([
    projectRef.get(),
    projectRef.collection(COL.tasks).doc(taskId).get(),
    projectRef.collection(COL.members).doc(callerId).get(),
  ]);
  if (!project.exists || !taskSnap.exists) fail('not_found');
  const task = taskSnap.data() as DocData;
  const memberIds = strings(project.get('memberIds'));
  const nudgeable: NudgeTask = {
    kind: typeof task.kind === 'string' ? task.kind : null,
    assigneeIds: strings(task.assigneeIds),
    responsibleIds: strings(task.responsibleIds),
    inheritedIds: strings(task.inheritedIds),
    completion: task.completion as NudgeTask['completion'],
    statusCategory: typeof task.statusCategory === 'string' ? task.statusCategory : null,
    archived: task.archived === true,
    deletedAt: task.deletedAt ?? null,
    movedTo: task.movedTo ?? null,
    waitingFor: waitingForOf(task, approvalOf(project.data())),
  };
  // Someone who can't see the task (removed from the project, unassigned) learns nothing about it.
  if (!canSeeTask(callerId, task, memberIds) && !strings(task.inheritedIds).includes(callerId))
    fail('not_found');
  // The change-Status right, as firestore.rules decide it: hasRole(projectId, ['owner',
  // 'member']) from the members doc, or the caller in the task's assigneeIds or inheritedIds (isTaskPerson;
  // task-only assignees have no members doc). `nudgeBlocker` combines the two via taskAccess.
  const role = member.exists ? roleOf(member.get('role')) : null;
  const blocker = nudgeBlocker(nudgeable, callerId, role);
  if (blocker) fail(blocker);
  if (project.get('archived') === true) fail('project_archived');

  const targets = nudgeTargets(nudgeable, callerId);
  const people = await db.getAll(...targets.map((id) => db.collection(COL.people).doc(id)));
  const nudgedIds: string[] = [];
  const notOnAppIds: string[] = [];
  for (const p of people) {
    if (!p.exists) continue;
    if (p.get('state') !== 'active') notOnAppIds.push(p.id);
    else if (canSeeTask(p.id, task, memberIds)) nudgedIds.push(p.id);
  }
  if (nudgedIds.length === 0) fail(notOnAppIds.length > 0 ? 'not_on_app' : 'no_assignees');

  // Once per task per day per person who nudges, in their zone (the zone it was sent in, so
  // changing the phone's zone doesn't open a second nudge the same day).
  const prefs = await db.doc(`${COL.people}/${callerId}/${COL.prefs}/main`).get();
  const timeZone = resolvePrefs(prefs.exists ? prefs.data() : null).timeZone;
  const dayKey = localDayKey(nowMs, timeZone);
  const stateRef = db.doc(`${COL.people}/${callerId}/${COL.nudges}/${taskId}`);
  await db.runTransaction(async (tx) => {
    const prev = await tx.get(stateRef);
    if (prev.exists && nudgedToday(prev.data() as NudgeState, nowMs)) fail('already_nudged');
    tx.set(stateRef, {
      projectId,
      taskId,
      at: FieldValue.serverTimestamp(),
      dayKey,
      timeZone,
      recipientIds: nudgedIds,
    } satisfies NudgeState<FieldValue>);
  });

  const meta = {
    ...taskMeta(task, project.data() ?? null),
    ...(nudgeable.waitingFor ? { toApprove: true } : {}),
  };
  const events: NotifyEvent[] = nudgedIds.map((id) => ({
    type: 'nudged',
    recipientId: id,
    actorId: callerId,
    projectId,
    taskId,
    meta,
  }));
  await deliver(db, events, {
    eventKey: nudgeEventKey(taskId, callerId, dayKey),
    nowMs,
    ...(input.sender ? { sender: input.sender } : {}),
  });
  return { ok: true, nudgedIds, notOnAppIds };
}
