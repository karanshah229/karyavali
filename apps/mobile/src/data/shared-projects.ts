import * as React from 'react';

import { useAuthStore } from '@/stores/auth';

import { projectCardAsProject } from './collab-mappers';
import { corpusLoaded, useCorpusTasks, type CorpusScope } from './corpus';
import { useProjectCards, type ProjectCardDoc } from './members';
import { buildTaskQuery, useAllProjects, useMyTasks } from './queries';

import type { ProjectDoc, TaskDoc } from './types';

/**
 * KD-79, KD-103: projects I am in with own tasks only: not a member, but assigned a task there once. The name, colour and Statuses come from
 * the project card; the tasks are those assigned to me and the subtasks below them (KD-77). Two
 * listeners per such project, shared with its screen (corpus.ts); none on the project itself.
 */

const SHARED_SCOPES = ['assigned', 'below'] as const satisfies readonly CorpusScope[];

const sharedQuery = (projectId: string, scope: CorpusScope) =>
  buildTaskQuery(scope === 'assigned' ? 'projectAssignedToMe' : 'projectBelowMine', {
    projectId,
    param: useAuthStore.getState().pid,
  });

/** The card as a project; somebody else's Personal project is not my Personal. */
const asSharedProject = (card: ProjectCardDoc): ProjectDoc => ({
  ...projectCardAsProject(card),
  personal: false,
});

/** Tasks can be both assigned to me and below one that is: once each. */
function useSharedTasks(projectIds: readonly string[]): TaskDoc[] {
  const tasks = useCorpusTasks(projectIds, sharedQuery, SHARED_SCOPES);
  return React.useMemo(
    () => [...new Map(tasks.map((t) => [`${t.projectId}/${t.id}`, t])).values()],
    [tasks],
  );
}

/** Cards of open projects I am not in. The card can be a moment behind the project, or ahead. */
function useCardsOfOthers(): { cards: ProjectCardDoc[]; mine: ReadonlySet<string> } {
  const pid = useAuthStore((s) => s.pid);
  const cards = useProjectCards().data;
  const projects = useAllProjects().data;
  return React.useMemo(() => {
    const mine = new Set(projects.map((p) => p.id));
    return {
      mine,
      cards: cards.filter(
        (c) => !c.archived && !mine.has(c.id) && !!pid && !c.memberIds.includes(pid),
      ),
    };
  }, [cards, projects, pid]);
}

/**
 * Am I in this project until someone removes me (KD-103)? Null when the card can't say: written by a
 * server from before KD-103, or somebody's Personal project, which has no other people. There a live
 * task assigned to me decides, as before.
 */
function inProject(card: ProjectCardDoc, pid: string | null): boolean | null {
  if (card.personal || !card.taskPeopleIds) return null;
  return !!pid && card.taskPeopleIds.includes(pid);
}

/**
 * For the Projects list: the projects I am in with own tasks only, also without a task (KD-103).
 * `accessIds` alone is not enough: it also names the creator of an unassigned task, and someone who
 * was removed and still has a task.
 *
 * Its own tasks are asked for once its card is here, so they come a step later than my projects.
 * Until they have answered, My Tasks says whether one is mine: that is asked for together with the
 * projects, so the whole list shows at once (KD-93).
 */
export function useSharedProjects(): {
  projects: ProjectDoc[];
  tasks: TaskDoc[];
  /** Those I can leave. */
  leavable: ReadonlySet<string>;
} {
  const pid = useAuthStore((s) => s.pid);
  const { cards } = useCardsOfOthers();
  const myTasks = useMyTasks().data;
  const ids = React.useMemo(() => cards.map((c) => c.id), [cards]);
  const tasks = useSharedTasks(ids);
  return React.useMemo(() => {
    const withTasks = projectsWithMyTasks(tasks, pid);
    const inMyTasks = projectsWithMyTasks(myTasks, pid);
    const hasTask = (id: string) =>
      withTasks.has(id) || (inMyTasks.has(id) && !corpusLoaded(id, 'assigned'));
    const listed = cards.filter((c) => inProject(c, pid) ?? hasTask(c.id));
    const ids = new Set(listed.map((c) => c.id));
    return {
      projects: listed.map(asSharedProject),
      tasks: tasks.filter((t) => ids.has(t.projectId)),
      leavable: new Set(listed.filter((c) => inProject(c, pid)).map((c) => c.id)),
    };
  }, [cards, tasks, myTasks, pid]);
}

export type SharedProject = {
  /**
   * Null when it is not known (yet), archived, or nothing of mine: I am not in it (any more) and no
   * task there is assigned to me. Removed but still assigned, it opens with those tasks.
   */
  project: ProjectDoc | null;
  tasks: TaskDoc[];
  /** I am in the project: it opens in full. */
  member: boolean;
  /** The project is known, its tasks have not answered yet. */
  loading: boolean;
};

/** One such project, for its screen. */
export function useSharedProject(projectId: string): SharedProject {
  const pid = useAuthStore((s) => s.pid);
  const { cards, mine } = useCardsOfOthers();
  const card = cards.find((c) => c.id === projectId) ?? null;
  const ids = React.useMemo(() => (card ? [projectId] : []), [card, projectId]);
  const tasks = useSharedTasks(ids);
  const member = mine.has(projectId);
  const loading = !!card && tasks.length === 0 && !corpusLoaded(projectId, 'assigned');
  return React.useMemo(() => {
    const open =
      !!card &&
      (loading || inProject(card, pid) === true || projectsWithMyTasks(tasks, pid).has(projectId));
    return {
      project: open && card ? asSharedProject(card) : null,
      tasks: open ? tasks : [],
      member,
      loading,
    };
  }, [card, tasks, pid, projectId, member, loading]);
}

function projectsWithMyTasks(tasks: readonly TaskDoc[], pid: string | null): Set<string> {
  return new Set(tasks.filter((t) => !!pid && t.assigneeIds.includes(pid)).map((t) => t.projectId));
}
