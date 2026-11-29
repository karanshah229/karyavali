/** Route href of a task detail screen: /project/[projectId]/task/[taskId]. */
export function taskHref(projectId: string, taskId: string) {
  return { pathname: '/project/[projectId]/task/[taskId]' as const, params: { projectId, taskId } };
}
