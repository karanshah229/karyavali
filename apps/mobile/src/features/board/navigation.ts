import type { Href } from 'expo-router';

/**
 * Hrefs agreed with the tasks feature (orchestrator, 2026-11-30). Built as strings because typed
 * routes are regenerated only when Metro runs.
 */
export function taskHref(projectId: string, taskId: string): Href {
  return `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}` as Href;
}

export function projectHref(projectId: string): Href {
  return `/project/${encodeURIComponent(projectId)}` as Href;
}

export function projectSubHref(
  projectId: string,
  page: 'settings' | 'statuses' | 'tags' | 'archived' | 'deleted',
): Href {
  return `/project/${encodeURIComponent(projectId)}/${page}` as Href;
}

export const ARCHIVED_PROJECTS_HREF = '/archived-projects' as Href;
export const NEW_PROJECT_HREF = '/new-project' as Href;
export const PROJECTS_HREF = '/projects' as Href;
