/**
 * Glue between the Firestore triggers / callables and the notification
 * planner + delivery: loads what the planner needs (project names, commenters,
 * sender-side names), then delivers.
 */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import { COL, shortTaskId, type InboxMeta, type Role } from '@karyavali/shared';
import type { DocData } from '../audit/diff';
import { approvalOf } from '../approval/plan';
import { planCommentNotifications } from '../collab/plan';
import {
  commentExcerpt,
  planCommentEvents,
  planJoinedEvents,
  planTaskNotifications,
  taskWriteMovesStatus,
  type NotifyEvent,
} from './plan';
import { storeBulkPart } from './bulk';
import { deliver, publicNames, throwIfUndelivered, type PushSender } from './service';

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
}

/** Snapshot of the task and project names for Inbox rows and pushes. */
export function taskMeta(task: DocData, project: DocData | null): InboxMeta {
  const key = typeof project?.key === 'string' ? project.key : null;
  const due = task.dueAt;
  return {
    taskTitle: typeof task.title === 'string' ? task.title : null,
    shortId: key ? shortTaskId(key, typeof task.number === 'number' ? task.number : null) : null,
    projectName: typeof project?.name === 'string' ? project.name : null,
    ...(due instanceof Timestamp
      ? { dueAtMs: due.toMillis(), dueHasTime: task.dueHasTime === true }
      : {}),
  };
}

const tasksCol = (db: Firestore, projectId: string) =>
  db.collection(COL.projects).doc(projectId).collection(COL.tasks);

/**
 * Everyone who has commented on a task (decision #7). Uses the server-kept
 * `commenterIds`; tasks commented on before M2b are backfilled once.
 */
export async function commentersOf(
  db: Firestore,
  projectId: string,
  taskId: string,
  task: DocData,
): Promise<string[]> {
  if (Array.isArray(task.commenterIds)) return strings(task.commenterIds);
  const ref = tasksCol(db, projectId).doc(taskId);
  const snap = await ref.collection(COL.comments).select('authorId').get();
  const ids = [...new Set(snap.docs.map((d) => d.get('authorId') as unknown))].filter(
    (x): x is string => typeof x === 'string' && !!x,
  );
  await ref.update({ commenterIds: ids }).catch(() => undefined);
  return ids;
}

function columnLookup(project: DocData | null) {
  const columns = Array.isArray(project?.columns)
    ? (project.columns as { id: string; name: string; category: string }[])
    : [];
  const deleted = (project?.deletedColumns ?? {}) as Record<
    string,
    { name: string; category: string }
  >;
  return (columnId: unknown) => {
    if (typeof columnId !== 'string') return { name: null, category: null, deleted: false };
    const live = columns.find((c) => c.id === columnId);
    if (live) return { name: live.name, category: live.category, deleted: false };
    const gone = deleted[columnId];
    if (gone) return { name: gone.name, category: gone.category, deleted: true };
    return { name: null, category: null, deleted: false };
  };
}

/** onTaskWrite: assigned / unassigned / status moved / completed. */
export async function notifyTaskWrite(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    taskId: string;
    before: DocData | null;
    after: DocData | null;
    project: DocData | null;
    actorId: string | null;
    /** M3 (A49): people who added a live Linked task of this task. */
    linkedAdderIds?: readonly string[];
    /**
     * M4: the write was made by this rule. The person whose change started it
     * (`actorId`) is treated as the actor and gets nothing; rows carry the rule
     * name and no actor (zap tile).
     */
    rule?: { ruleId: string; ruleName: string } | null;
    /** KD-48: the write is part of this bulk change: store what it would send. */
    bulk?: DocumentReference | null;
    sender?: PushSender;
  },
): Promise<number> {
  const { before, after, project, projectId, taskId, bulk } = input;
  if (!after || !project) {
    if (bulk) await storeBulkPart(db, bulk, { projectId, taskId, events: [] });
    return 0;
  }
  const commenterIds = taskWriteMovesStatus(before, after)
    ? await commentersOf(db, projectId, taskId, after)
    : [];
  const events = planTaskNotifications(before, after, {
    projectId,
    taskId,
    actorId: input.actorId,
    memberIds: strings(project.memberIds),
    commenterIds,
    linkedAdderIds: input.linkedAdderIds ?? [],
    approval: approvalOf(project),
    columnOf: columnLookup(project),
    meta: taskMeta(after, project),
  });
  if (bulk) {
    await storeBulkPart(db, bulk, { projectId, taskId, events, sender: input.sender });
    return 0;
  }
  if (events.length === 0) return 0;
  const rule = input.rule;
  const final = rule
    ? events.map((e) => ({
        ...e,
        actorId: null,
        meta: { ...e.meta, ruleName: rule.ruleName, ruleId: rule.ruleId },
      }))
    : events;
  const r = await deliver(db, final, { eventKey: input.eventId, sender: input.sender });
  throwIfUndelivered(r);
  logger.debug('task notifications', { projectId, taskId, n: r.length });
  return r.length;
}

/** onCommentWrite (create): mentioned, replied, commented. Also records the commenter. */
export async function notifyNewComment(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    taskId: string;
    commentId: string;
    comment: DocData;
    parentAuthorId: string | null;
    sender?: PushSender;
  },
): Promise<number> {
  const { projectId, taskId, comment } = input;
  const authorId = comment.authorId as string;
  const taskRef = tasksCol(db, projectId).doc(taskId);
  const [taskSnap, projectSnap] = await Promise.all([
    taskRef.get(),
    db.collection(COL.projects).doc(projectId).get(),
  ]);
  const task = taskSnap.data();
  if (!task || task.deletedAt != null) return 0;
  const previous = (await commentersOf(db, projectId, taskId, task)).filter(
    (id) => id !== authorId,
  );
  if (!strings(task.commenterIds).includes(authorId))
    await taskRef.update({ commenterIds: FieldValue.arrayUnion(authorId) });

  const mentionIds = strings(comment.mentionIds);
  const plan = planCommentNotifications({
    authorId,
    assigneeIds: strings(task.assigneeIds),
    creatorId: typeof task.creatorId === 'string' ? task.creatorId : null,
    mentionIds,
    parentAuthorId: input.parentAuthorId,
    previousCommenterIds: previous,
  });
  const names = await publicNames(db, mentionIds);
  const body = typeof comment.body === 'string' ? comment.body : '';
  const events = planCommentEvents(plan, {
    projectId,
    taskId,
    commentId: input.commentId,
    actorId: authorId,
    task,
    memberIds: strings(projectSnap.get('memberIds')),
    excerpt: commentExcerpt(body, (id) => names.get(id)),
    meta: taskMeta(task, projectSnap.data() ?? null),
  });
  if (events.length === 0) return 0;
  const r = await deliver(db, events, { eventKey: input.eventId, sender: input.sender });
  throwIfUndelivered(r);
  return r.length;
}

/** A comment edit added mentions: tell the newly mentioned people (they can see the task). */
export async function notifyAddedMentions(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    taskId: string;
    commentId: string;
    comment: DocData;
    addedMentionIds: string[];
    sender?: PushSender;
  },
): Promise<number> {
  if (input.addedMentionIds.length === 0) return 0;
  const authorId = input.comment.authorId as string;
  const [taskSnap, projectSnap] = await Promise.all([
    tasksCol(db, input.projectId).doc(input.taskId).get(),
    db.collection(COL.projects).doc(input.projectId).get(),
  ]);
  const task = taskSnap.data();
  if (!task || task.deletedAt != null) return 0;
  const names = await publicNames(db, strings(input.comment.mentionIds));
  const body = typeof input.comment.body === 'string' ? input.comment.body : '';
  const events = planCommentEvents(
    {
      mentioned: input.addedMentionIds.filter((id) => id !== authorId),
      repliedTo: null,
      others: [],
    },
    {
      projectId: input.projectId,
      taskId: input.taskId,
      commentId: input.commentId,
      actorId: authorId,
      task,
      memberIds: strings(projectSnap.get('memberIds')),
      excerpt: commentExcerpt(body, (id) => names.get(id)),
      meta: taskMeta(task, projectSnap.data() ?? null),
    },
  );
  const r = await deliver(db, events, { eventKey: input.eventId, sender: input.sender });
  throwIfUndelivered(r);
  return r.length;
}

/** Open tasks of a project ("You're a Member. 4 open tasks."). */
async function openTaskCount(db: Firestore, projectId: string): Promise<number | null> {
  try {
    const agg = await tasksCol(db, projectId)
      .where('archived', '==', false)
      .where('deletedAt', '==', null)
      .where('statusCategory', 'in', ['open', 'in_progress'])
      .count()
      .get();
    return agg.data().count;
  } catch (err) {
    logger.warn('open task count failed', { projectId, error: String(err) });
    return null;
  }
}

/** onMemberWrite: added to project (push), role changed (Inbox only). */
export async function notifyMemberWrite(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    personId: string;
    before: DocData | null;
    after: DocData | null;
    sender?: PushSender;
  },
): Promise<number> {
  const { before, after, projectId, personId } = input;
  if (!after) return 0;
  let e: NotifyEvent | null = null;
  const project = (await db.collection(COL.projects).doc(projectId).get()).data() ?? null;
  if (!project || project.personal === true) return 0;
  const projectMeta: InboxMeta = {
    projectName: typeof project.name === 'string' ? project.name : null,
  };
  // M4: people added by an import get its one Inbox row instead (no push).
  if (!before && after.via === 'import') return 0;
  if (!before && after.via !== 'creator') {
    const actor = typeof after.addedBy === 'string' ? after.addedBy : null;
    if (actor === personId) return 0;
    e = {
      type: 'added_to_project',
      recipientId: personId,
      actorId: actor,
      projectId,
      taskId: null,
      meta: {
        ...projectMeta,
        role: (after.role as Role) ?? null,
        openTaskCount: await openTaskCount(db, projectId),
      },
    };
  } else if (
    before &&
    before.role !== after.role &&
    before.role !== 'owner' &&
    after.role !== 'owner'
  ) {
    const actor = typeof after.lastModifiedBy === 'string' ? after.lastModifiedBy : null;
    if (actor === personId) return 0;
    e = {
      type: 'role_changed',
      recipientId: personId,
      actorId: actor,
      projectId,
      taskId: null,
      meta: { ...projectMeta, role: (after.role as Role) ?? null },
    };
  }
  if (!e) return 0;
  const r = await deliver(db, [e], { eventKey: input.eventId, sender: input.sender });
  throwIfUndelivered(r);
  return r.length;
}

/** Callables (leave, remove, transfer): one project event for one person. */
export async function notifyProjectEvent(
  db: Firestore,
  input: {
    eventKey: string;
    type: 'member_left' | 'removed_from_project' | 'owner_transferred';
    projectId: string;
    recipientId: string;
    actorId: string;
    sender?: PushSender;
  },
): Promise<void> {
  if (input.recipientId === input.actorId) return;
  try {
    const project = await db.collection(COL.projects).doc(input.projectId).get();
    await deliver(
      db,
      [
        {
          type: input.type,
          recipientId: input.recipientId,
          actorId: input.actorId,
          projectId: input.projectId,
          taskId: null,
          meta: {
            projectName:
              typeof project.get('name') === 'string' ? (project.get('name') as string) : null,
          },
        },
      ],
      { eventKey: input.eventKey, sender: input.sender },
    );
  } catch (err) {
    logger.error('project notification failed', {
      ...input,
      sender: undefined,
      error: String(err),
    });
  }
}

/**
 * A dormant person signed up: tell everyone who assigned them or added them
 * while dormant (from their own Inbox, written while dormant). The person's
 * own backlog stays in their Inbox, unread; no catch-up pushes are sent.
 */
export async function notifyJoined(
  db: Firestore,
  input: { eventId: string; personId: string; sender?: PushSender },
): Promise<number> {
  const snap = await db
    .collection(COL.people)
    .doc(input.personId)
    .collection(COL.inbox)
    .where('type', 'in', ['assigned', 'assigned_tasks', 'added_to_project'])
    .limit(300)
    .get();
  const events = planJoinedEvents(
    input.personId,
    snap.docs.map((d) => d.data()),
  );
  if (events.length === 0) return 0;
  return (await deliver(db, events, { eventKey: `${input.eventId}_joined`, sender: input.sender }))
    .length;
}
