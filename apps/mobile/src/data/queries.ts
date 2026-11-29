import {
  collection,
  collectionGroup,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentData,
  type Query,
} from '@react-native-firebase/firestore';
import * as React from 'react';

import {
  COL,
  PARAM,
  paths,
  TASK_QUERIES,
  type AuditEvent,
  type Project,
  type Task,
  type TaskQueryName,
  type TimestampLike,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import {
  millis,
  projectIdFromTaskPath,
  toHistoryEvent,
  toPin,
  toProjectDoc,
  toTaskDoc,
} from './mappers';
import { useLiveDoc, useLiveQuery } from './subscribe';

import type {
  DocState,
  HistoryEvent,
  ListState,
  Pin,
  ProjectDoc,
  SyncMeta,
  TaskDoc,
} from './types';

/**
 * Read hooks. Every hook is live (onSnapshot with metadata) and offline-first. Task queries are
 * the backend's `TASK_QUERIES` applied literally (each has a composite index and a rules test).
 */

const usePid = () => useAuthStore((s) => s.pid);

/** Builds a `TASK_QUERIES` shape. `projectId` for collection scope, `param` replaces PARAM. */
export function buildTaskQuery(
  name: TaskQueryName,
  opts: { projectId?: string; param?: unknown; max?: number },
): Query<DocumentData> {
  const shape = TASK_QUERIES[name];
  let q: Query<DocumentData> =
    shape.scope === 'collection'
      ? collection(db(), `${paths.project(opts.projectId ?? '')}/${COL.tasks}`)
      : collectionGroup(db(), COL.tasks);
  for (const [field, op, value] of shape.where) {
    q = query(q, where(field, op, value === PARAM ? opts.param : value));
  }
  for (const [field, dir] of shape.orderBy) q = query(q, orderBy(field, dir));
  if (opts.max) q = query(q, limit(opts.max));
  return q;
}

function taskMapper(projectId: string) {
  return (d: { id: string; data(): DocumentData | undefined }, meta: SyncMeta) =>
    toTaskDoc(projectId, d.id, (d.data() ?? {}) as Partial<Task<TimestampLike>>, meta);
}

// ---------- projects ----------

/** All my projects (`memberIds array-contains pid`), archived included. */
export function useAllProjects(): ListState<ProjectDoc> {
  const pid = usePid();
  return useLiveQuery(
    pid ? `projects:${pid}` : null,
    () => query(collection(db(), COL.projects), where('memberIds', 'array-contains', pid)),
    (d, meta) => toProjectDoc(d.id, d.data() as Partial<Project<TimestampLike>>, meta),
  );
}

/** Open (not archived) projects: Personal first, then most recently updated (J1). */
export function sortProjectsForList(projects: readonly ProjectDoc[]): ProjectDoc[] {
  return projects
    .filter((p) => !p.archived)
    .sort((a, b) => {
      if (a.personal !== b.personal) return a.personal ? -1 : 1;
      return (millis(b.updatedAt) ?? Infinity) - (millis(a.updatedAt) ?? Infinity);
    });
}

/** Open projects in J1 order. */
export function useProjects(): ListState<ProjectDoc> {
  const all = useAllProjects();
  return React.useMemo(() => ({ ...all, data: sortProjectsForList(all.data) }), [all]);
}

/** Archived projects (J11), most recently updated first. */
export function useArchivedProjects(): ListState<ProjectDoc> {
  const all = useAllProjects();
  return React.useMemo(
    () => ({
      ...all,
      data: all.data
        .filter((p) => p.archived)
        .sort((a, b) => (millis(b.updatedAt) ?? 0) - (millis(a.updatedAt) ?? 0)),
    }),
    [all],
  );
}

export function useProject(projectId: string | null | undefined): DocState<ProjectDoc> {
  return useLiveDoc(
    projectId ? `project:${projectId}` : null,
    () => doc(db(), paths.project(projectId as string)),
    (d, meta) => toProjectDoc(d.id, (d.data() ?? {}) as Partial<Project<TimestampLike>>, meta),
  );
}

// ---------- tasks ----------

/**
 * Live tasks of a project (TASK_QUERIES.board): not archived, not deleted, subtasks included,
 * in (columnId, order). Board and List views show `parentId == null` as cards (`topLevel`).
 */
export function useBoardTasks(projectId: string | null | undefined): ListState<TaskDoc> {
  return useLiveQuery(
    projectId ? `board:${projectId}` : null,
    () => buildTaskQuery('board', { projectId: projectId as string }),
    taskMapper(projectId ?? ''),
  );
}

/** Archived tasks (J9), newest first. */
export function useArchivedTasks(projectId: string | null | undefined): ListState<TaskDoc> {
  return useLiveQuery(
    projectId ? `archived:${projectId}` : null,
    () => buildTaskQuery('archived', { projectId: projectId as string }),
    taskMapper(projectId ?? ''),
  );
}

/** Deleted tasks (J10), newest first; cascade-deleted subtasks have `deletedWith`. */
export function useDeletedTasks(projectId: string | null | undefined): ListState<TaskDoc> {
  return useLiveQuery(
    projectId ? `deleted:${projectId}` : null,
    () => buildTaskQuery('deleted', { projectId: projectId as string }),
    taskMapper(projectId ?? ''),
  );
}

/** One task. Deleted tasks are returned too (check `deletedAt`). */
export function useTask(
  projectId: string | null | undefined,
  taskId: string | null | undefined,
): DocState<TaskDoc> {
  return useLiveDoc(
    projectId && taskId ? `task:${projectId}/${taskId}` : null,
    () => doc(db(), paths.task(projectId as string, taskId as string)),
    taskMapper(projectId ?? ''),
  );
}

/** Direct subtasks (TASK_QUERIES.subtasks): not deleted, in order; archived ones included. */
export function useSubtasks(
  projectId: string | null | undefined,
  parentId: string | null | undefined,
): ListState<TaskDoc> {
  return useLiveQuery(
    projectId && parentId ? `subtasks:${projectId}/${parentId}` : null,
    () => buildTaskQuery('subtasks', { projectId: projectId as string, param: parentId }),
    taskMapper(projectId ?? ''),
  );
}

function collectionGroupMapper(
  d: { id: string; ref: { path: string }; data(): DocumentData },
  meta: SyncMeta,
) {
  return toTaskDoc(
    projectIdFromTaskPath(d.ref.path),
    d.id,
    d.data() as Partial<Task<TimestampLike>>,
    meta,
  );
}

/** My Tasks, open (TASK_QUERIES.myTasksOpen): I am responsible, not done. Has `projectId`. */
export function useMyOpenTasks(): ListState<TaskDoc> {
  const pid = usePid();
  return useLiveQuery(
    pid ? `my-open:${pid}` : null,
    () => buildTaskQuery('myTasksOpen', { param: pid }),
    collectionGroupMapper,
  );
}

/** My Tasks, done (TASK_QUERIES.myTasksDone), most recently updated first, up to `max`. */
export function useMyDoneTasks(max = 50): ListState<TaskDoc> {
  const pid = usePid();
  return useLiveQuery(
    pid ? `my-done:${pid}:${max}` : null,
    () => buildTaskQuery('myTasksDone', { param: pid, max }),
    collectionGroupMapper,
  );
}

/** Open + recent done tasks I am responsible for (both My Tasks queries merged). */
export function useMyTasks(): ListState<TaskDoc> {
  const open = useMyOpenTasks();
  const done = useMyDoneTasks();
  return React.useMemo(
    () => ({
      data: [...open.data, ...done.data],
      loading: open.loading || done.loading,
      error: open.error ?? done.error,
    }),
    [open, done],
  );
}

/** History of a task, newest first (audit/{eventId}, written by Functions). */
export function useTaskHistory(
  projectId: string | null | undefined,
  taskId: string | null | undefined,
): ListState<HistoryEvent> {
  return useLiveQuery(
    projectId && taskId ? `history:${projectId}/${taskId}` : null,
    () =>
      query(
        collection(db(), `${paths.task(projectId as string, taskId as string)}/${COL.audit}`),
        orderBy('at', 'desc'),
      ),
    (d) => toHistoryEvent(d.id, d.data() as Partial<AuditEvent<TimestampLike>>),
  );
}

// ---------- pins ----------

/** My pins (projects and tasks), in pin order. */
export function usePins(): ListState<Pin> {
  const pid = usePid();
  const state = useLiveQuery(
    pid ? `pins:${pid}` : null,
    () => collection(db(), `${paths.person(pid as string)}/${COL.pins}`),
    (d) => toPin(d.id, d.data() as Partial<Omit<Pin, 'id'>>),
  );
  return React.useMemo(
    () => ({ ...state, data: [...state.data].sort((a, b) => (a.order < b.order ? -1 : 1)) }),
    [state],
  );
}

/** Pinned project ids and `${projectId}/${taskId}` task keys, for quick lookups. */
export function usePinLookup(): { projects: Set<string>; tasks: Set<string>; pins: Pin[] } {
  const { data } = usePins();
  return React.useMemo(
    () => ({
      projects: new Set(data.filter((p) => p.kind === 'project').map((p) => p.projectId)),
      tasks: new Set(
        data.filter((p) => p.kind === 'task').map((p) => `${p.projectId}/${p.taskId ?? ''}`),
      ),
      pins: data,
    }),
    [data],
  );
}

// ---------- search corpus ----------

/**
 * Everything on this phone for on-device Search (X1): my projects (archived included) and, per
 * project, its live tasks (board query) plus archived tasks. Deleted tasks are never included.
 */
export function useSearchCorpus(): {
  projects: ProjectDoc[];
  tasks: TaskDoc[];
  loading: boolean;
} {
  const projects = useAllProjects();
  const [byKey, setByKey] = React.useState<Record<string, TaskDoc[]>>({});
  const ids = projects.data.map((p) => p.id).join('|');

  React.useEffect(() => {
    if (!ids) return;
    const unsubs = ids.split('|').flatMap((projectId) =>
      (['board', 'archived'] as const).map((name) =>
        onSnapshot(
          buildTaskQuery(name, { projectId }),
          (snap) =>
            setByKey((s) => ({
              ...s,
              [`${name}:${projectId}`]: snap.docs.map((d) =>
                toTaskDoc(projectId, d.id, d.data() as Partial<Task<TimestampLike>>, {
                  pending: d.metadata.hasPendingWrites,
                  fromCache: d.metadata.fromCache,
                }),
              ),
            })),
          () => undefined,
        ),
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [ids]);

  const tasks = React.useMemo(() => {
    const keep = new Set(ids.split('|'));
    return Object.entries(byKey)
      .filter(([key]) => keep.has(key.slice(key.indexOf(':') + 1)))
      .flatMap(([, list]) => list);
  }, [byKey, ids]);

  return { projects: projects.data, tasks, loading: projects.loading };
}
