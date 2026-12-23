/**
 * KD-39 Nudge (T3 ⋯ "Nudge"): the creator of an open task reminds its assignees to finish it.
 * Every rule is checked here, not only in the app: the caller is the task's creator and can
 * still see it, the task is a live, open (not done), unarchived task (not a Linked task) in an
 * unarchived project, and the creator has not nudged it yet today in their time zone. Then each
 * assignee who is on Karyavali, can see the task and has not done their part gets an Inbox row
 * "{actor} nudged you: {task}" and a push on the Reminders switch. Assignees not on Karyavali
 * yet are returned so the app can offer the WhatsApp message instead.
 *
 * Recipients (decision #7 read for a nudge): only assignees. The creator, commenters and the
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
  type NudgeErrorCode,
  type NudgeResult,
  type NudgeState,
  type NudgeTask,
} from '@karyavali/shared';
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
  not_creator: 'Only the person who created this task can nudge',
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
  const [project, taskSnap] = await Promise.all([
    projectRef.get(),
    projectRef.collection(COL.tasks).doc(taskId).get(),
  ]);
  if (!project.exists || !taskSnap.exists) fail('not_found');
  const task = taskSnap.data() as DocData;
  const memberIds = strings(project.get('memberIds'));
  const nudgeable: NudgeTask = {
    kind: typeof task.kind === 'string' ? task.kind : null,
    creatorId: typeof task.creatorId === 'string' ? task.creatorId : '',
    assigneeIds: strings(task.assigneeIds),
    completion: task.completion as NudgeTask['completion'],
    statusCategory: typeof task.statusCategory === 'string' ? task.statusCategory : null,
    archived: task.archived === true,
    deletedAt: task.deletedAt ?? null,
    movedTo: task.movedTo ?? null,
  };
  // A creator who can no longer see the task (removed from the project) learns nothing about it.
  if (!canSeeTask(callerId, task, memberIds)) fail('not_found');
  const blocker = nudgeBlocker(nudgeable, callerId);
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

  // Once per task per day in the creator's zone (the zone it was sent in, so changing the
  // phone's zone doesn't open a second nudge the same day).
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

  const meta = taskMeta(task, project.data() ?? null);
  const events: NotifyEvent[] = nudgedIds.map((id) => ({
    type: 'nudged',
    recipientId: id,
    actorId: callerId,
    projectId,
    taskId,
    meta,
  }));
  await deliver(db, events, {
    eventKey: nudgeEventKey(taskId, dayKey),
    nowMs,
    ...(input.sender ? { sender: input.sender } : {}),
  });
  return { ok: true, nudgedIds, notOnAppIds };
}
