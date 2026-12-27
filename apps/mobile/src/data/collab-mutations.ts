import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type FieldValue,
} from '@react-native-firebase/firestore';

import * as C from '@karyavali/shared';
import {
  COL,
  paths,
  type CompletionMode,
  type ReactionKey,
  type RelationType,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { orderAtEnd } from './board';
import { newId } from './mutations';
import { commit } from './write';

import type { CommentDoc, RelationDoc } from './collab-mappers';
import type { ProjectDoc, TaskDoc } from './types';

/**
 * M2 writes for shared work (mobile-task): assignees and completion, comments and reactions,
 * relations. Same rules as mutations.ts: shared builders with `serverTimestamp()`, never awaited,
 * failures land in `useWriteErrors` (label + task id).
 */

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

const now = (): FieldValue => serverTimestamp();
const ref = (path: string) => doc(db(), path);
type Ids = { projectId: string; taskId: string };
const ids = (task: Pick<TaskDoc, 'projectId' | 'id'>): Ids => ({
  projectId: task.projectId,
  taskId: task.id,
});

/** Labels of comment writes (the composer matches a rejected send by this label). */
export const COMMENT_WRITE_LABEL = 'Send comment';

// ---------- assignees and completion ----------

/** With what names the approver (KD-94). */
type ProjectForCompletion = Pick<ProjectDoc, 'id' | 'columns' | ApproverFields>;
type ApproverFields = 'approver' | 'ownerApprover' | 'cannotApprove' | 'ownerId' | 'memberIds';
type TaskForCompletion = Pick<
  TaskDoc,
  | 'projectId'
  | 'id'
  | 'kind'
  | 'statusCategory'
  | 'completion'
  | 'assigneeIds'
  | 'inheritedIds'
  | 'creatorId'
  | 'approver'
  | 'needsPhoto'
>;

/** KD-94: who approves this task. */
export function setTaskApprover(task: Pick<TaskDoc, 'projectId' | 'id'>, approver: string | null) {
  commit(
    updateDoc(
      ref(paths.task(task.projectId, task.id)),
      C.setTaskApprover<unknown>(requirePid(), approver, now()) as DocumentData,
    ),
    { label: 'Edit task', ...ids(task) },
  );
}

/** KD-91: finishing this task takes a photo, or not any more. */
export function setNeedsPhoto(task: Pick<TaskDoc, 'projectId' | 'id'>, value: boolean) {
  commit(
    updateDoc(
      ref(paths.task(task.projectId, task.id)),
      C.setNeedsPhoto<unknown>(requirePid(), value, now()) as DocumentData,
    ),
    { label: 'Edit task', ...ids(task) },
  );
}

/** KD-94 "Send back": everyone's part is open again. */
export function sendBackTask(
  task: Pick<TaskDoc, 'projectId' | 'id' | 'completion'>,
  reason: string | null,
) {
  const hadPhotos = Object.keys(task.completion.photos ?? {}).length > 0;
  commit(
    updateDoc(
      ref(paths.task(task.projectId, task.id)),
      C.sendBackTask<unknown>(requirePid(), reason, now(), hadPhotos) as DocumentData,
    ),
    { label: 'Reopen task', ...ids(task) },
  );
}

export type AssignOptions = {
  /** "Also add to project" (owner only): these people become Members in the same batch. */
  addToProject?: readonly { personId: string; state: C.PersonState }[];
};

/** Replace the assignees (T10 Done). Owner and Members. */
export function setAssignees(
  task: Pick<TaskDoc, 'projectId' | 'id' | 'creatorId'>,
  assigneeIds: readonly string[],
  opts: AssignOptions = {},
) {
  const pid = requirePid();
  const patch = C.setAssignees<unknown>(task, assigneeIds, pid, now());
  const add = opts.addToProject ?? [];
  if (add.length === 0) {
    commit(updateDoc(ref(paths.task(task.projectId, task.id)), patch as DocumentData), {
      label: 'Assign',
      ...ids(task),
    });
    return;
  }
  const batch = writeBatch(db());
  batch.update(ref(paths.task(task.projectId, task.id)), patch as DocumentData);
  for (const p of add) {
    batch.set(
      ref(paths.member(task.projectId, p.personId)),
      C.buildMember<unknown>(
        {
          personId: p.personId,
          personState: p.state,
          role: 'member',
          addedBy: pid,
          via: 'assignment',
          viaTaskId: task.id,
        },
        now(),
      ) as DocumentData,
    );
  }
  commit(batch.commit(), { label: 'Assign', ...ids(task) });
}

/** "Unassign me" (any assignee, task-only people included). */
export function unassignMe(task: Pick<TaskDoc, 'projectId' | 'id' | 'creatorId' | 'assigneeIds'>) {
  const pid = requirePid();
  commit(
    updateDoc(ref(paths.task(task.projectId, task.id)), C.unassignMe<unknown>(task, pid, now())),
    { label: 'Unassign', ...ids(task) },
  );
}

/**
 * Change the completion mode (T3 mode menu). Switching Everyone → Anyone when someone's part is
 * done completes the task now ("Completes the task now"): the move is written in the same update.
 */
export function setCompletionMode(
  project: ProjectForCompletion,
  task: TaskForCompletion,
  mode: CompletionMode,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
) {
  const pid = requirePid();
  let patch: DocumentData = C.setCompletionMode<unknown>(pid, mode, now());
  const doneCount = Object.keys(task.completion.doneBy ?? {}).length;
  // KD-94: with an approver it waits for them instead. KD-91: the server checks the photos.
  if (
    mode === 'any' &&
    doneCount > 0 &&
    task.statusCategory !== 'done' &&
    !C.approverOf(task, project) &&
    !C.needsPhoto(task)
  ) {
    const done = C.firstColumnOf(project.columns, 'done');
    if (done)
      patch = {
        ...patch,
        columnId: done.id,
        statusCategory: 'done',
        order: orderAtEnd(targetTasks),
      };
  }
  commit(updateDoc(ref(paths.task(task.projectId, task.id)), patch), {
    label: 'Edit task',
    ...ids(task),
  });
}

/**
 * "Mark done" on my line in Everyone completes (or the ring): marks my part; the task moves to
 * the first Done status when that completes it (shared completeTask).
 */
export function markPartDone(
  project: ProjectForCompletion,
  task: TaskForCompletion,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
) {
  const pid = requirePid();
  commit(
    updateDoc(
      ref(paths.task(task.projectId, task.id)),
      C.completeTask<unknown>(
        { project, task, actorId: pid, order: orderAtEnd(targetTasks) },
        now(),
      ),
    ),
    { label: 'Complete task', ...ids(task) },
  );
}

/**
 * "Mark not done" / reopening in Everyone completes: removes only my entry. A done task goes to
 * the first In progress status when other parts stay done, else the first Not started one.
 */
export function markPartNotDone(
  project: Pick<ProjectDoc, 'id' | 'columns'>,
  task: Pick<TaskDoc, 'projectId' | 'id' | 'statusCategory' | 'completion' | 'assigneeIds'>,
  targetTasks: readonly Pick<TaskDoc, 'order'>[] = [],
  onlyOwnCompletion = false,
) {
  const pid = requirePid();
  commit(
    updateDoc(
      ref(paths.task(task.projectId, task.id)),
      C.uncompleteTask<unknown>(
        { project, task, actorId: pid, order: orderAtEnd(targetTasks), onlyOwnCompletion },
        now(),
      ),
    ),
    { label: 'Reopen task', ...ids(task) },
  );
}

// ---------- comments ----------

/** A new comment (client id, shows at once with "Sending"). Returns its id. */
export function addComment(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  body: string,
  replyTo?: Pick<CommentDoc, 'id' | 'parentCommentId'> | null,
  /** M2b: attachment ids created for this comment (composer paperclip, max 4). */
  attachmentIds?: readonly string[],
): string {
  const pid = requirePid();
  const commentsPath = `${paths.task(task.projectId, task.id)}/${COL.comments}`;
  const id = newId(commentsPath);
  const comment = C.buildNewComment<unknown>(
    {
      authorId: pid,
      body,
      replyTo: replyTo ?? null,
      ...(attachmentIds?.length ? { attachmentIds: [...attachmentIds] } : {}),
    },
    now(),
  );
  commit(setDoc(ref(paths.comment(task.projectId, task.id, id)), comment as DocumentData), {
    label: COMMENT_WRITE_LABEL,
    ...ids(task),
  });
  return id;
}

export function editComment(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  comment: Pick<CommentDoc, 'id' | 'authorId' | 'deletedAt'>,
  body: string,
) {
  const pid = requirePid();
  commit(
    updateDoc(
      ref(paths.comment(task.projectId, task.id, comment.id)),
      C.editComment<unknown>(comment, body, pid, now()),
    ),
    { label: 'Edit comment', ...ids(task) },
  );
}

export function deleteComment(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  comment: Pick<CommentDoc, 'id' | 'authorId' | 'deletedAt'>,
) {
  const pid = requirePid();
  commit(
    updateDoc(
      ref(paths.comment(task.projectId, task.id, comment.id)),
      C.deleteComment<unknown>(comment, pid, now()),
    ),
    { label: 'Delete comment', ...ids(task) },
  );
}

export function toggleReaction(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  comment: Pick<CommentDoc, 'id' | 'reactions' | 'deletedAt'>,
  key: ReactionKey,
) {
  const pid = requirePid();
  commit(
    updateDoc(
      ref(paths.comment(task.projectId, task.id, comment.id)),
      C.toggleReaction<unknown>(comment, key, pid, now()),
    ),
    { label: 'React', ...ids(task) },
  );
}

// ---------- relations ----------

/**
 * Add a relation from `task` to another task (T12). Re-adding a removed relation, or changing its
 * type, updates the existing doc. Returns the relation id.
 */
export function addRelation(
  task: Pick<TaskDoc, 'projectId' | 'id'>,
  type: RelationType,
  other: Pick<TaskDoc, 'projectId' | 'id'>,
  existing?: Pick<RelationDoc, 'id'> | null,
): string {
  const pid = requirePid();
  if (existing) {
    commit(
      updateDoc(
        ref(paths.link(task.projectId, task.id, existing.id)),
        C.changeRelationType<unknown>(type, pid, now()),
      ),
      { label: 'Add relation', ...ids(task) },
    );
    return existing.id;
  }
  const { id, relation } = C.buildRelation<unknown>(
    {
      projectId: task.projectId,
      taskId: task.id,
      type,
      otherProjectId: other.projectId,
      otherTaskId: other.id,
      actorId: pid,
    },
    now(),
  );
  commit(setDoc(ref(paths.link(task.projectId, task.id, id)), relation as DocumentData), {
    label: 'Add relation',
    ...ids(task),
  });
  return id;
}

export function removeRelation(task: Pick<TaskDoc, 'projectId' | 'id'>, relationId: string) {
  const pid = requirePid();
  commit(
    updateDoc(
      ref(paths.link(task.projectId, task.id, relationId)),
      C.removeRelation<unknown>(pid, now()),
    ),
    { label: 'Remove relation', ...ids(task) },
  );
}
