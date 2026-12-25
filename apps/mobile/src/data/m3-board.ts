import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type FieldValue,
} from '@react-native-firebase/firestore';

import * as C from '@karyavali/shared';
import {
  COL,
  paths,
  type MoveTaskRequest,
  type MoveTaskResult,
  type TaskSource,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { callMoveTask } from '@/lib/firebase/callables';
import { useAuthStore } from '@/stores/auth';

import { orderAtEnd } from './board';
import { callableErrorCode } from './member-ops';
import { newId } from './mutations';
import { commit } from './write';

import type { ProjectDoc, TaskDoc } from './types';

/**
 * M3 board writes (ux-spec 12A.2–12A.8) on the shared contracts: Linked tasks (mirrors.ts), Move
 * to project (move.ts, a callable: needs a connection) and Make a copy (copy.ts, one offline
 * batch). Like mutations.ts, Firestore writes are never awaited (`commit`).
 */

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

const now = (): FieldValue => serverTimestamp();
const ref = (path: string) => doc(db(), path);

// ---------- Linked tasks ----------

type HolderProject = Pick<ProjectDoc, 'id' | 'columns'>;
type SourceProject = Pick<ProjectDoc, 'id' | 'name' | 'key' | 'color' | 'archived' | 'columns'> &
  Partial<Pick<ProjectDoc, 'deletedColumns'>>;

/**
 * Order key at the end of a status of `projectId`, read from the phone's cache first (works
 * offline). Falls back to a fresh key when nothing can be read.
 */
async function endOrder(projectId: string, columnId: string): Promise<string> {
  try {
    const snap = await getDocs(
      query(
        collection(db(), `${paths.project(projectId)}/${COL.tasks}`),
        where('columnId', '==', columnId),
      ),
    );
    return orderAtEnd(snap.docs.map((d) => ({ order: String(d.data()?.order ?? '') })));
  } catch {
    return orderAtEnd([]);
  }
}

/**
 * Adds a Linked task of `original` to `holder` (T15 / T17). Works offline with the values on the
 * phone; the server checks access on sync. Returns the Linked task's id.
 */
export async function addLinkedTask(input: {
  holder: HolderProject;
  original: TaskDoc;
  originalProject: SourceProject;
}): Promise<string> {
  const pid = requirePid();
  const source = C.originalOf(input.original.projectId, input.original.id, input.original);
  const category = input.original.statusCategory;
  const column = C.mirrorTargetColumn(input.holder.columns, category);
  const order = column ? await endOrder(input.holder.id, column.id) : orderAtEnd([]);
  const { id, task } = C.buildMirror<unknown>(
    {
      holderProjectId: input.holder.id,
      holderProject: input.holder,
      source,
      sourceTask: input.original,
      sourceProject: input.originalProject,
      order,
      actorId: pid,
    },
    now(),
  );
  commit(setDoc(ref(paths.task(input.holder.id, id)), task as DocumentData), {
    label: 'Add Linked task',
    projectId: input.holder.id,
    taskId: id,
  });
  return id;
}

/** Id of the Linked task of `original` in any holder project. */
export function linkedTaskId(original: Pick<TaskDoc, 'projectId' | 'id' | 'kind' | 'source'>) {
  const s = C.originalOf(original.projectId, original.id, original);
  return C.mirrorDocId(s.projectId, s.taskId);
}

/** Undo within T15 / T17 and "Remove from {project}": soft delete (Owners and Members can restore). */
export function removeLinkedTask(projectId: string, taskId: string) {
  commit(updateDoc(ref(paths.task(projectId, taskId)), C.removeMirror(requirePid(), now())), {
    label: 'Remove Linked task',
    projectId,
    taskId,
  });
}

/** Card drag, "Move to" and the placement pill. Throws `not_allowed` for a disallowed status. */
export function placeLinkedTask(
  project: Pick<ProjectDoc, 'id' | 'columns'>,
  task: Pick<TaskDoc, 'id' | 'linkState' | 'snapshot'>,
  columnId: string,
  order: string,
) {
  const patch = C.placeMirror<unknown>(
    {
      holderProject: project,
      mirror: { linkState: task.linkState ?? null, snapshot: task.snapshot ?? null },
      columnId,
      order,
      actorId: requirePid(),
    },
    now(),
  );
  commit(updateDoc(ref(paths.task(project.id, task.id)), patch as DocumentData), {
    label: 'Move task',
    projectId: project.id,
    taskId: task.id,
  });
}

export function setLinkedArchived(projectId: string, taskId: string, archived: boolean) {
  commit(
    updateDoc(
      ref(paths.task(projectId, taskId)),
      C.setMirrorArchived(requirePid(), archived, now()) as DocumentData,
    ),
    { label: archived ? 'Archive' : 'Unarchive', projectId, taskId },
  );
}

/** T18 was answered "Add": never show it again on this account (prefs.seen, E58). */
export function markLinkedWarningSeen() {
  const pid = requirePid();
  commit(
    setDoc(ref(paths.prefs(pid)), C.markSeen('linkedTaskWarning', now()) as DocumentData, {
      merge: true,
    }),
    { label: 'Notifications' },
  );
}

// ---------- Move to project ----------

export type MoveOutcome =
  { ok: true; result: MoveTaskResult } | { ok: false; code: C.MoveErrorCode | string };

/** The `moveTask` callable (T19 "Move"). Needs a connection; never throws. */
export async function moveTaskToProject(request: MoveTaskRequest): Promise<MoveOutcome> {
  try {
    return { ok: true, result: await callMoveTask(request) };
  } catch (error) {
    return { ok: false, code: callableErrorCode(error) };
  }
}

// ---------- Make a copy ----------

/** Live tasks in a project's first Not started status (where new and copied tasks land). */
export function firstOpenTasks(
  project: Pick<ProjectDoc, 'columns'>,
  tasks: readonly TaskDoc[],
): TaskDoc[] {
  const open = C.firstColumnOf(project.columns, 'open');
  return open ? tasks.filter((t) => t.columnId === open.id) : [];
}

export type CopyRequest = {
  original: TaskDoc;
  originalProject: Pick<ProjectDoc, 'id' | 'tags' | 'fieldDefs'>;
  target: Pick<ProjectDoc, 'id' | 'columns' | 'tags' | 'defaultCompletionMode' | 'fieldDefs'>;
  title: string;
  includeSubtasks: boolean;
  includeChecklist: boolean;
  includeAssignees: boolean;
  /** Live descendants of the original (any depth). */
  subtasks: readonly TaskDoc[];
  /** Tasks in the target's first Not started status (order key). */
  targetSiblings?: readonly Pick<TaskDoc, 'order'>[];
};

/** T16 "Copy": the copy and its subtasks in one batch (works offline). Returns the copy's ids. */
export function copyTask(req: CopyRequest): { projectId: string; taskId: string } {
  const pid = requirePid();
  const tasksPath = `${paths.project(req.target.id)}/${COL.tasks}`;
  const result = C.buildTaskCopy<unknown>(
    {
      original: {
        projectId: req.original.projectId,
        taskId: req.original.id,
        task: req.original,
        tags: req.originalProject.tags,
        fieldDefs: req.originalProject.fieldDefs,
      },
      target: {
        projectId: req.target.id,
        columns: req.target.columns,
        tags: req.target.tags,
        defaultCompletionMode: req.target.defaultCompletionMode,
        fieldDefs: req.target.fieldDefs,
      },
      title: req.title,
      includeSubtasks: req.includeSubtasks,
      includeChecklist: req.includeChecklist,
      includeAssignees: req.includeAssignees,
      subtasks: req.subtasks.map((t) => ({ id: t.id, task: t })),
      newId: () => newId(tasksPath),
      actorId: pid,
      order: orderAtEnd(req.targetSiblings ?? []),
    },
    now(),
  );
  const batch = writeBatch(db());
  batch.set(ref(paths.task(req.target.id, result.root.id)), result.root.task as DocumentData);
  for (const s of result.subtasks)
    batch.set(ref(paths.task(req.target.id, s.id)), s.task as DocumentData);
  commit(batch.commit(), {
    label: 'Make a copy',
    projectId: req.target.id,
    taskId: result.root.id,
  });
  return { projectId: req.target.id, taskId: result.root.id };
}

export type { TaskSource };
