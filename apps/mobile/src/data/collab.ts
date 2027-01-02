import {
  collection,
  doc,
  orderBy,
  query,
  where,
  type DocumentData,
} from '@react-native-firebase/firestore';
import * as React from 'react';

import {
  COL,
  paths,
  type Comment,
  type Relation,
  type Role,
  type Task,
  type TimestampLike,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import {
  projectCardAsProject,
  toCommentDoc,
  toRelationDoc,
  type CommentDoc,
  type RelationDoc,
} from './collab-mappers';
import { corpusFromCache } from './corpus';
import { projectIdFromTaskPath, toTaskDoc } from './mappers';
import { roleOf, useMyMembership, useProjectCard, useProjectCards } from './members';
import { buildTaskQuery, useProject, useSearchCorpus } from './queries';
import { useLiveDoc, useLiveQuery } from './subscribe';

import type { DocState, ListState, ProjectDoc, SyncMeta, TaskDoc } from './types';

/**
 * M2 read hooks for shared work (mobile-task): project cards for task-only access, my role,
 * comments, relations, tasks assigned to me anywhere, and public profiles for names. All live and
 * offline-first like the M1 hooks (subscribe.ts).
 */

const usePid = () => useAuthStore((s) => s.pid);

/** A listener refused by the rules (access removed): RN Firebase reports `firestore/permission-denied`. */
export function isPermissionDenied(code: string | null | undefined): boolean {
  return !!code && code.includes('permission-denied');
}

// ---------- project access (member, or task-only through the project card) ----------

export type ProjectAccess = {
  /** The project, or its card for task-only people. */
  project: ProjectDoc | null;
  /** My role; null when I am not a member (task-only access, or none). */
  role: Role | null;
  /** True while neither the project nor the card has answered. */
  loading: boolean;
};

/**
 * The project as I may see it, with my role, from live listeners (E41): a member reads the project
 * and their member doc; anyone else falls back to the project card.
 */
export function useProjectAccess(projectId: string | null | undefined): ProjectAccess {
  const pid = usePid();
  const projectState = useProject(projectId);
  // Removed from the project while a screen is open: the project listener is refused (E41).
  const refused = isPermissionDenied(projectState.error);
  const member =
    !refused && !!projectState.data && !!pid && projectState.data.memberIds.includes(pid);
  // Read the card in parallel until membership is known: a non-member's project listener only
  // gives up after its retries, and task-only people should not wait for that.
  const cardState = useProjectCard(member ? null : projectId);
  const membership = useMyMembership(
    member && projectState.data?.ownerId !== pid ? projectId : null,
  );
  const card = React.useMemo(
    () => (cardState.data ? projectCardAsProject(cardState.data) : null),
    [cardState.data],
  );
  const project = member ? projectState.data : (card ?? (refused ? null : projectState.data));
  const role: Role | null = member
    ? (roleOf(pid, projectState.data, membership.data) ?? 'viewer')
    : null;
  return {
    project,
    role,
    loading: !project && (projectState.loading || cardState.loading),
  };
}

// ---------- comments and relations ----------

/** Every comment of a task, oldest first (SUB_QUERIES.comments), deleted ones included. */
export function useComments(
  projectId: string | null | undefined,
  taskId: string | null | undefined,
): ListState<CommentDoc> {
  return useLiveQuery(
    projectId && taskId ? `comments:${projectId}/${taskId}` : null,
    () =>
      query(
        collection(db(), `${paths.task(projectId as string, taskId as string)}/${COL.comments}`),
        orderBy('createdAt', 'asc'),
      ),
    (d, meta) => toCommentDoc(d.id, d.data() as Partial<Comment<TimestampLike>>, meta),
  );
}

/** Every relation doc of a task (SUB_QUERIES.relations); show the live ones. */
export function useRelations(
  projectId: string | null | undefined,
  taskId: string | null | undefined,
): ListState<RelationDoc> {
  return useLiveQuery(
    projectId && taskId ? `relations:${projectId}/${taskId}` : null,
    () => collection(db(), `${paths.task(projectId as string, taskId as string)}/${COL.links}`),
    (d, meta) => toRelationDoc(d.id, d.data() as Partial<Relation<TimestampLike>>, meta),
  );
}

/** The other task of a relation: missing at once when it can't be read (hidden row). */
export function useOtherTask(
  projectId: string | null | undefined,
  taskId: string | null | undefined,
): DocState<TaskDoc> {
  return useLiveDoc(
    projectId && taskId ? `other-task:${projectId}/${taskId}` : null,
    () => doc(db(), paths.task(projectId as string, taskId as string)),
    (d, meta) =>
      toTaskDoc(projectId ?? '', d.id, (d.data() ?? {}) as Partial<Task<TimestampLike>>, meta),
    { retry: false },
  );
}

// ---------- tasks assigned to me ----------

function groupMapper(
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

/**
 * Live tasks I am assigned to anywhere (TASK_QUERIES.assignedToMe), including other people's
 * projects where I only have task-only access. For Search and My Tasks.
 */
export function useAssignedToMe(max = 200): ListState<TaskDoc> {
  const pid = usePid();
  return useLiveQuery(
    pid ? `assigned:${pid}:${max}` : null,
    () => buildTaskQuery('assignedToMe', { param: pid, max }),
    groupMapper,
  );
}

/** T3 subtasks for someone outside the project: all of them, through a task above (KD-77). */
export function useSubtasksSharedWithMe(
  projectId: string | null | undefined,
  parentId: string | null | undefined,
  enabled: boolean,
): ListState<TaskDoc> {
  const pid = usePid();
  return useLiveQuery(
    enabled && pid && projectId && parentId ? `subtasks-shared:${projectId}/${parentId}` : null,
    () => {
      // Two PARAMs (parent id, then my pid): build by hand.
      const base = collection(db(), `${paths.project(projectId as string)}/${COL.tasks}`);
      return query(
        base,
        where('parentId', '==', parentId),
        where('inheritedIds', 'array-contains', pid),
        where('deletedAt', '==', null),
        orderBy('order', 'asc'),
      );
    },
    (d, meta) => toTaskDoc(projectId ?? '', d.id, d.data() as Partial<Task<TimestampLike>>, meta),
  );
}

// ---------- everything I can see (Search, T12, My Tasks names) ----------

export type VisibleCorpus = {
  /** My projects, plus cards of projects where I only have task-only access. */
  projects: ProjectDoc[];
  /** Tasks of my projects (live + archived) and tasks assigned to me elsewhere. */
  tasks: TaskDoc[];
  /** Projects I see only through task assignments (person icon on chips, never in PROJECTS). */
  taskOnlyProjectIds: ReadonlySet<string>;
  loading: boolean;
  /** See `ListState.fromCache`. */
  fromCache?: boolean;
};

/**
 * On-device corpus for M2 Search and T12 (m2-plan "Search scaling"): every project I belong to,
 * plus tasks assigned to me in projects I am not a member of, with their project cards.
 */
export function useVisibleCorpus(): VisibleCorpus {
  const corpus = useSearchCorpus();
  const assigned = useAssignedToMe();
  const cards = useProjectCards();
  return React.useMemo(() => {
    const memberIds = new Set(corpus.projects.map((p) => p.id));
    const taskOnlyProjects = cards.data
      .filter((c) => !memberIds.has(c.id))
      .map((c) => projectCardAsProject(c));
    const extra = assigned.data.filter((t) => !memberIds.has(t.projectId));
    return {
      projects: [...corpus.projects, ...taskOnlyProjects],
      tasks: [...corpus.tasks, ...extra],
      taskOnlyProjectIds: new Set(
        [...taskOnlyProjects.map((p) => p.id), ...extra.map((t) => t.projectId)].filter(
          (id) => !memberIds.has(id),
        ),
      ),
      loading: corpus.loading,
      fromCache: corpusFromCache() || !!assigned.fromCache,
    };
  }, [corpus, assigned.data, assigned.fromCache, cards.data]);
}
