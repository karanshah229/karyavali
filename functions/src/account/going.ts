/** Set on a project just before it is deleted: triggers skip History for its hard deletes. */
export const PROJECT_DELETING_FIELD = 'deletingAt';

/** A project that is gone or being deleted by an account deletion. */
export function projectGoing(project: Record<string, unknown> | null | undefined): boolean {
  return !project || (project[PROJECT_DELETING_FIELD] ?? null) !== null;
}
