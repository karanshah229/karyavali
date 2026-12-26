import * as React from 'react';

import { useAuthStore } from '@/stores/auth';

import { projectCardAsProject } from './collab-mappers';
import { corpusLoaded, useCorpusTasks, type CorpusScope } from './corpus';
import { useProjectCards, type ProjectCardDoc } from './members';
import { buildTaskQuery, useAllProjects, useMyTasks } from './queries';

import type { ProjectDoc, TaskDoc } from './types';

/**
 * KD-79: projects I am not a member of, but have tasks in. The name, colour and Statuses come from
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
 * For the Projects list: a project is in it while at least one live task there is assigned to me.
 * The card alone is not enough: it also names the creator of an unassigned task, and it follows
 * an "Unassign me" only when the server has run.
 *
 * Its own tasks are asked for once its card is here, so they come a step later than my projects.
 * Until they have answered, My Tasks says whether one is mine: that is asked for together with the
 * projects, so the whole list shows at once (KD-93).
 */
export function useSharedProjects(): { projects: ProjectDoc[]; tasks: TaskDoc[] } {
  const pid = useAuthStore((s) => s.pid);
  const { cards } = useCardsOfOthers();
  const myTasks = useMyTasks().data;
  const ids = React.useMemo(() => cards.map((c) => c.id), [cards]);
  const tasks = useSharedTasks(ids);
  return React.useMemo(() => {
    const withTasks = projectsWithMyTasks(tasks, pid);
    const inMyTasks = projectsWithMyTasks(myTasks, pid);
    const listed = (id: string) =>
      withTasks.has(id) || (inMyTasks.has(id) && !corpusLoaded(id, 'assigned'));
    return {
      projects: cards.filter((c) => listed(c.id)).map(asSharedProject),
      tasks: tasks.filter((t) => listed(t.projectId)),
    };
  }, [cards, tasks, myTasks, pid]);
}

export type SharedProject = {
  /** Null while I have no task there (any more), when it is archived, or not known yet. */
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
    const open = !!card && (loading || projectsWithMyTasks(tasks, pid).has(projectId));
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
