/**
 * Presence on T3 (M3: F9, decision #14; ux-spec 12A.16, E55, A65) in the
 * Realtime Database (presence only; Firestore holds everything else).
 *
 * Paths (key = `presenceKey(projectId, taskId)`, so a Linked task in one
 * project never shares presence with the same original's Linked task in
 * another project, nor with the original itself):
 *
 *   /presence/{key}/{personId}/{connectionId}: { at: ServerValue.TIMESTAMP }
 *   /taskAccess/{key}/{personId}: true            (written by Functions only)
 *
 * The app, while T3 of a shared task is open (`showsPresence`):
 *   1. reads `/taskAccess/{key}/{myPid}`; if it is missing, hides the pill;
 *   2. writes its own entry with `onDisconnect().remove()`, removes it on
 *      leaving T3 or backgrounding, and calls `goOffline()` when no shared T3
 *      is open;
 *   3. listens to `/presence/{key}` and shows `presentPeople(value, me)`.
 * Rules: read `/presence/{key}` only when on its access list; write only
 * under your own pid, and only while on the list (removing is always allowed).
 *
 * The access list is kept by Functions: project members (Owner, Member,
 * Viewer) plus the task's assignees; for a Linked task, the holder project's
 * members only (never the original's people). It is rewritten on task create,
 * assignee change, delete (removed), restore and move, and on every member
 * change of the project (fan-out to its tasks).
 */
import type { PersonId, ProjectId, TaskId } from './types';

export const RTDB = { presence: 'presence', taskAccess: 'taskAccess' } as const;

/** The RTDB key of a task (project-scoped). */
export function presenceKey(projectId: ProjectId, taskId: TaskId): string {
  return `${projectId}__${taskId}`;
}

export const presencePaths = {
  task: (key: string) => `${RTDB.presence}/${key}`,
  entry: (key: string, personId: PersonId, connectionId: string) =>
    `${RTDB.presence}/${key}/${personId}/${connectionId}`,
  access: (key: string) => `${RTDB.taskAccess}/${key}`,
  myAccess: (key: string, personId: PersonId) => `${RTDB.taskAccess}/${key}/${personId}`,
} as const;

/** Value of `/presence/{key}`: person → connection → { at }. */
export type PresenceValue = Record<PersonId, Record<string, { at?: unknown } | null> | null> | null;

/** People here now (each once, never me), most recent arrival first. */
export function presentPeople(value: PresenceValue, me: PersonId): PersonId[] {
  if (!value) return [];
  const latest = new Map<PersonId, number>();
  for (const [pid, conns] of Object.entries(value)) {
    if (pid === me || !conns) continue;
    const ats = Object.values(conns)
      .map((c) => (c && typeof c.at === 'number' ? c.at : 0))
      .filter((n) => n >= 0);
    if (ats.length) latest.set(pid, Math.max(...ats));
  }
  return [...latest.entries()].sort((a, b) => b[1] - a[1]).map(([pid]) => pid);
}

/**
 * Does T3 show presence at all (A65)? Only when other people can see the
 * task: a project with 2+ members, assignees other than me, or a Linked task
 * in such a project.
 */
export function showsPresence(input: {
  projectMemberCount: number;
  assigneeIds: readonly PersonId[];
  me: PersonId;
}): boolean {
  return input.projectMemberCount >= 2 || input.assigneeIds.some((id) => id !== input.me);
}

/** The access list a task should have in `/taskAccess` (what the Function writes). */
export function taskAccessList(input: {
  kind: string | null | undefined;
  memberIds: readonly PersonId[];
  assigneeIds?: readonly PersonId[] | null;
  deleted: boolean;
}): PersonId[] {
  if (input.deleted) return [];
  const ids =
    input.kind === 'mirror'
      ? [...input.memberIds]
      : [...input.memberIds, ...(input.assigneeIds ?? [])];
  return [
    ...new Set(ids.filter((id) => typeof id === 'string' && id && !/[.#$[\]/]/.test(id))),
  ].sort();
}
