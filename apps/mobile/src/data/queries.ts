import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  limit,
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
  corpusBoardTasks,
  corpusVersion,
  subscribeCorpus,
  useCorpusTasks,
  type CorpusScope,
} from './corpus';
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
  const live = useLiveQuery(
    projectId ? `board:${projectId}` : null,
    () => buildTaskQuery('board', { projectId: projectId as string }),
    taskMapper(projectId ?? ''),
  );
  // Until its own listener answers, J3 shows the tasks the corpus (Projects list, Search) already
  // has for this project: the same query, so the same tasks.
  const waiting = live.loading && !!projectId;
  const subscribe = React.useCallback(
    (fn: () => void) => (waiting ? subscribeCorpus(fn) : () => undefined),
    [waiting],
  );
  const v = React.useSyncExternalStore(subscribe, corpusVersion);
  return React.useMemo(() => {
    if (!waiting) return live;
    const cached = corpusBoardTasks(projectId as string);
    return cached ? { data: cached, loading: false, error: null } : live;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, waiting, projectId, v]);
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

/**
 * One task read once (not a listener), for queued work that finishes after its screen closed
 * (offline dormant assignee, ux-spec F2). Pending local writes are included. Null when missing.
 */
export async function fetchTask(projectId: string, taskId: string): Promise<TaskDoc | null> {
  const snap = await getDoc(doc(db(), paths.task(projectId, taskId)));
  const exists = typeof snap.exists === 'function' ? snap.exists() : Boolean(snap.exists);
  if (!exists) return null;
  return taskMapper(projectId)(snap, {
    pending: snap.metadata.hasPendingWrites,
    fromCache: snap.metadata.fromCache,
  });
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

/**
 * KD-91 (TASK_QUERIES.waitingForMe): tasks that wait for my approval, one query for all projects.
 * The Function that keeps `waitingFor` is a moment behind: check each with `waitingApprover`.
 */
export function useTasksWaitingForMe(enabled: boolean): ListState<TaskDoc> {
  const pid = usePid();
  return useLiveQuery(
    enabled && pid ? `waiting-for:${pid}` : null,
    () => buildTaskQuery('waitingForMe', { param: pid }),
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

/**
 * Open + recent done tasks I am responsible for (both My Tasks queries merged). `loading` until
 * the open ones are known: the done ones alone would look like "nothing to do". With open tasks
 * it does not wait for the done ones.
 */
export function useMyTasks(): ListState<TaskDoc> {
  const open = useMyOpenTasks();
  const done = useMyDoneTasks();
  return React.useMemo(() => {
    const waiting = (list: ListState<TaskDoc>) => list.loading || !!list.unconfirmed;
    return {
      data: [...open.data, ...done.data],
      loading: waiting(open) || (open.data.length === 0 && waiting(done)),
      error: open.error ?? done.error,
      ...(open.fromCache || done.fromCache ? { fromCache: true } : {}),
    };
  }, [open, done]);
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

const corpusQuery = (projectId: string, scope: CorpusScope) =>
  buildTaskQuery(scope === 'archived' ? 'archived' : 'board', { projectId });

/**
 * Everything on this phone for on-device Search (X1): my projects (archived included) and, per
 * project, its live tasks (board query) plus archived tasks. Deleted tasks are never included.
 * Listeners are shared between consumers and added / removed one project at a time (corpus.ts).
 */
const LIVE_ONLY = ['board'] as const;

/**
 * Live tasks of my open projects, for the Projects list (counts and due / mine filters). Lighter
 * than useSearchCorpus: no archived projects, no archived tasks.
 */
export function useOpenProjectsTasks(): TaskDoc[] {
  const projects = useAllProjects();
  const ids = React.useMemo(
    () => projects.data.filter((p) => !p.archived).map((p) => p.id),
    [projects.data],
  );
  return useCorpusTasks(ids, corpusQuery, LIVE_ONLY);
}

/** Live tasks of these projects, for a count while something is open (none: no listeners). */
export function useProjectsTasks(projectIds: readonly string[]): TaskDoc[] {
  return useCorpusTasks(projectIds, corpusQuery, LIVE_ONLY);
}

/**
 * `enabled: false` starts no task listeners. Pass it from anything that is mounted but not shown: two
 * listeners per project keep Firestore's one queue busy, and every change made meanwhile waits
 * behind them, also on this phone (KD-59: 4 s after a page load with 500 projects).
 */
export function useSearchCorpus({ enabled = true }: { enabled?: boolean } = {}): {
  projects: ProjectDoc[];
  tasks: TaskDoc[];
  loading: boolean;
} {
  const projects = useAllProjects();
  const ids = React.useMemo(
    () => (enabled ? projects.data.map((p) => p.id) : []),
    [projects.data, enabled],
  );
  const tasks = useCorpusTasks(ids, corpusQuery);
  return { projects: projects.data, tasks, loading: projects.loading };
}
