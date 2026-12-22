/**
 * Delete account (KD-36, decisions-log 2026-12-22): the `deleteAccount`
 * callable and the plan it follows, shared by the function (which carries it
 * out) and the app (which shows it before asking for the typed confirmation).
 *
 * What happens to each project the person is a member of:
 * - their Personal project, and projects no one else on Karyavali has joined
 *   (no other active member; pending people are "Not on Karyavali yet"), are
 *   deleted with their tasks;
 * - shared projects they own go to the longest-standing active Member (else
 *   the longest-standing active Viewer), then they leave;
 * - other shared projects: they leave.
 * They are unassigned from every live task elsewhere; tasks, comments and
 * time they wrote in shared projects stay, shown under the app's name for a
 * person it no longer knows ("Someone").
 */
import type { PersonId, ProjectId, Role } from './types';

/** The callable's name (asia-south1, like the others). */
export const DELETE_ACCOUNT_CALLABLE = 'deleteAccount';

/** What the app sends once the person typed the confirmation word (the server checks it). */
export const DELETE_ACCOUNT_CONFIRM = 'DELETE';

/** `{ preview: true }` returns the plan only; `{ confirm: 'DELETE' }` deletes. */
export interface DeleteAccountRequest {
  preview?: boolean;
  confirm?: string;
}

export interface DeleteAccountProject {
  projectId: ProjectId;
  name: string;
  personal: boolean;
}

export interface DeleteAccountHandOver extends DeleteAccountProject {
  /** The person who becomes the Owner. */
  toPersonId: PersonId;
}

export interface DeleteAccountPlan {
  /** Personal project and projects no one else has joined: deleted with their tasks. */
  deleteProjects: DeleteAccountProject[];
  /** Shared projects they own: ownership moves to `toPersonId`, then they leave. */
  handOver: DeleteAccountHandOver[];
  /** Other shared projects: they leave. */
  leaveProjects: DeleteAccountProject[];
  /** Live tasks in projects that stay where they are an assignee (they are unassigned). */
  assignedTaskCount: number;
}

export interface DeleteAccountResult {
  ok: true;
  plan: DeleteAccountPlan;
  /** Only after a deletion: what was removed (counts per kind, for logs and tests). */
  deleted?: Record<string, number>;
}

/** One membership of the person, as the plan needs it. */
export interface PlanMember {
  personId: PersonId;
  role: Role;
  state: 'active' | 'pending';
  /** When they were added (ms); unknown sorts last. */
  addedAtMs: number | null;
}

export interface PlanProject {
  projectId: ProjectId;
  name: string;
  personal: boolean;
  ownerId: PersonId | null;
  members: readonly PlanMember[];
}

/**
 * Who takes over a shared project from `pid`: the active Member added
 * earliest, else the active Viewer added earliest; null when no one else
 * on Karyavali is in it. Ties go to the smaller personId (stable).
 */
export function successorOf(pid: PersonId, members: readonly PlanMember[]): PersonId | null {
  const others = members.filter((m) => m.personId !== pid && m.state === 'active');
  for (const role of ['owner', 'member', 'viewer'] as const) {
    const pick = others
      .filter((m) => m.role === role)
      .sort(
        (a, b) =>
          (a.addedAtMs ?? Number.MAX_SAFE_INTEGER) - (b.addedAtMs ?? Number.MAX_SAFE_INTEGER) ||
          a.personId.localeCompare(b.personId),
      )[0];
    if (pick) return pick.personId;
  }
  return null;
}

/** The plan for `pid` over the projects they are a member of. */
export function planAccountDeletion(
  pid: PersonId,
  projects: readonly PlanProject[],
  assignedTaskCount = 0,
): DeleteAccountPlan {
  const plan: DeleteAccountPlan = {
    deleteProjects: [],
    handOver: [],
    leaveProjects: [],
    assignedTaskCount,
  };
  for (const p of projects) {
    const base = { projectId: p.projectId, name: p.name, personal: p.personal };
    if (p.personal) {
      plan.deleteProjects.push(base);
      continue;
    }
    const next = successorOf(pid, p.members);
    if (next === null) plan.deleteProjects.push(base);
    else if (p.ownerId === pid) plan.handOver.push({ ...base, toPersonId: next });
    else plan.leaveProjects.push(base);
  }
  const byName = (a: DeleteAccountProject, b: DeleteAccountProject) =>
    Number(b.personal) - Number(a.personal) || a.name.localeCompare(b.name);
  plan.deleteProjects.sort(byName);
  plan.handOver.sort(byName);
  plan.leaveProjects.sort(byName);
  return plan;
}
