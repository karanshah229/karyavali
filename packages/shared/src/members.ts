/**
 * Members and roles (M2: G1, G2, G9, L1, G6). Write contracts for
 * projects/{projectId}/members/{personId}, role permissions for the UI, and
 * the callable contracts for changes rules cannot make safely.
 *
 * Who writes what:
 * - Invite (owner): the app gets a personId from `ensureDormantPerson(phone)`
 *   (or a contact match), then writes `buildMember(...)` with `setDoc`.
 *   Rules check the role, `via`, and that `state` matches the person:
 *   pending for people not on Karyavali yet, active otherwise.
 * - "Add as a Member" when assigning (owner only, ux-spec A28): the same,
 *   with `via: 'assignment'`, role `member` and `viaTaskId`.
 * - Someone assigned a task who is not a member is in the project with "Own tasks only" (KD-103):
 *   no member doc and not in `memberIds`, but in the project card's `taskPeopleIds`. Functions add
 *   them; the same callables let them leave or be removed.
 * - The Personal project never has other members (A21): rules refuse.
 * - Role change (owner, Member <-> Viewer): `changeMemberRole` with `updateDoc`.
 * - Leave, remove, transfer ownership: callables (`MEMBER_CALLABLES`), so
 *   History knows who did it and ownership moves atomically.
 * - `memberIds` on the project, pending -> active on sign-up, and the
 *   membership History are maintained by Functions.
 */
import { stampPatch, serverTimeOr, type Patch, type ServerTimeMarker } from './contracts';
import type { Member, MemberVia, PersonId, PersonState, ProjectId, Role } from './types';
import { ContractError } from './validation';

export interface NewMemberInput {
  personId: PersonId;
  /** From peoplePublic/{personId}.state (or the contact match / ensureDormantPerson result). */
  personState: PersonState;
  role: Exclude<Role, 'owner'>;
  addedBy: PersonId;
  via: Exclude<MemberVia, 'creator'>;
  /** With via 'assignment': the task being assigned (its History shows "added {name} to the project"). */
  viaTaskId?: string | null;
}

/**
 * A member doc for projects/{projectId}/members/{personId}. Write with
 * `setDoc(doc(db, paths.member(projectId, personId)), member)`.
 */
export function buildMember<TS = ServerTimeMarker>(input: NewMemberInput, now?: TS): Member<TS> {
  if (!input.personId) throw new ContractError('required', 'personId');
  if (!input.addedBy) throw new ContractError('required', 'addedBy');
  if (input.personId === input.addedBy) throw new ContractError('not_allowed', 'personId');
  if (input.role !== 'member' && input.role !== 'viewer')
    throw new ContractError('invalid', 'role');
  if (input.via !== 'invite' && input.via !== 'assignment')
    throw new ContractError('invalid', 'via');
  if (input.via === 'assignment' && input.role !== 'member')
    throw new ContractError('invalid', 'role');
  return {
    role: input.role,
    state: input.personState === 'active' ? 'active' : 'pending',
    addedBy: input.addedBy,
    addedAt: serverTimeOr(now),
    via: input.via,
    ...(input.via === 'assignment' && input.viaTaskId ? { viaTaskId: input.viaTaskId } : {}),
  };
}

/** Owner changes another person's role between Member and Viewer. */
export function changeMemberRole<TS = ServerTimeMarker>(
  actorId: PersonId,
  role: Exclude<Role, 'owner'>,
  now?: TS,
): Patch<TS> {
  if (role !== 'member' && role !== 'viewer') throw new ContractError('invalid', 'role');
  return stampPatch(actorId, serverTimeOr(now), { role });
}

// ---------------------------------------------------------------- permissions

/** What a person may do in a project, for showing or hiding controls. Rules enforce the same. */
export interface ProjectPermissions {
  /** See the project, its View and all tasks. */
  viewProject: boolean;
  /** Create tasks, edit any field, assign, move, delete, add relations. */
  editTasks: boolean;
  /** Write comments and reactions (Viewers do not, A11). */
  comment: boolean;
  /** Project settings, Statuses, renaming/deleting tags, default completion. */
  editSettings: boolean;
  /** Add new tags from the tag picker (owner and members, ux-spec E40). */
  createTags: boolean;
  /** Invite, change roles, remove members, transfer ownership. */
  manageMembers: boolean;
  /** Add a non-member as Member while assigning ("Add as a Member", owner only). */
  addByAssignment: boolean;
  /** Restore deleted tasks (Owners and Members, KD-48). */
  restoreTasks: boolean;
  /** Leave the project (everyone but the owner, who must transfer first). */
  leave: boolean;
}

const NONE: ProjectPermissions = {
  viewProject: false,
  editTasks: false,
  comment: false,
  editSettings: false,
  createTags: false,
  manageMembers: false,
  addByAssignment: false,
  restoreTasks: false,
  leave: false,
};

/**
 * Permissions for a role; `null` = not a member. Pass `personal` for the
 * Personal project, which never has other members (A21).
 */
export function projectPermissions(
  role: Role | null | undefined,
  opts: { personal?: boolean } = {},
): ProjectPermissions {
  switch (role) {
    case 'owner':
      return {
        ...OWNER,
        manageMembers: !opts.personal,
        addByAssignment: !opts.personal,
      };
    case 'member':
      return {
        ...NONE,
        viewProject: true,
        editTasks: true,
        comment: true,
        createTags: true,
        restoreTasks: true,
        leave: true,
      };
    case 'viewer':
      return { ...NONE, viewProject: true, leave: true };
    default:
      return NONE;
  }
}

const OWNER: ProjectPermissions = {
  viewProject: true,
  editTasks: true,
  comment: true,
  editSettings: true,
  createTags: true,
  manageMembers: true,
  addByAssignment: true,
  restoreTasks: true,
  leave: false,
};

/**
 * Access to one task:
 * - `full`: owner or member.
 * - `task_only`: assigned to the task or to a task above it (`inheritedIds`),
 *   and not an editor of the project (not a member, or a Viewer; rights follow
 *   the assignment, ux-spec 12.1/E15). They edit the task and its subtasks,
 *   also who is assigned, archive and delete (KD-77), but complete only for
 *   themselves. What needs `full`: see `TaskPermissions.full`.
 * - `read`: a Viewer who is not assigned, or a non-member who is only the
 *   responsible creator of an unassigned task.
 * - `none`.
 */
export type TaskAccess = 'full' | 'task_only' | 'read' | 'none';

export function taskAccess(
  role: Role | null | undefined,
  task: {
    assigneeIds?: readonly PersonId[] | null;
    responsibleIds?: readonly PersonId[] | null;
    inheritedIds?: readonly PersonId[] | null;
  },
  personId: PersonId,
): TaskAccess {
  if (role === 'owner' || role === 'member') return 'full';
  if ((task.assigneeIds ?? []).includes(personId) || (task.inheritedIds ?? []).includes(personId))
    return 'task_only';
  if (role === 'viewer' || (task.responsibleIds ?? []).includes(personId)) return 'read';
  return 'none';
}

/** What `task_only` (and `full`) people may do on a task. */
export interface TaskPermissions {
  /**
   * Title, notes, dates, priority, tags, checklist items, subtasks, who is assigned, archive and
   * delete (firestore.rules `assigneeEdit`, `assigneeCreates`).
   */
  edit: boolean;
  /**
   * Owners and Members only: move to another project, relations, repeat (and removing the due
   * date of a task that has one), custom fields, cover and attachments of the task,
   * completion mode, restore.
   */
  full: boolean;
  changeStatus: boolean;
  completeOwn: boolean;
  tickChecklist: boolean;
  comment: boolean;
  /** Pass `onlyOwnCompletion: true` to moveTask / reopenTask / uncompleteTask. */
  onlyOwnCompletion: boolean;
}

export function taskPermissions(access: TaskAccess): TaskPermissions {
  const full = access === 'full';
  const onTask = full || access === 'task_only';
  return {
    edit: onTask,
    full,
    changeStatus: onTask,
    completeOwn: onTask,
    tickChecklist: onTask,
    comment: onTask,
    onlyOwnCompletion: access === 'task_only',
  };
}

/** Members sorted for the Members screen (J12): owner, members, viewers; pending last in each. */
export function sortMembers<T extends { personId: PersonId; role: Role; state: string }>(
  members: readonly T[],
  nameOf: (personId: PersonId) => string = (id) => id,
): T[] {
  const rank: Record<Role, number> = { owner: 0, member: 1, viewer: 2 };
  return [...members].sort(
    (a, b) =>
      rank[a.role] - rank[b.role] ||
      Number(a.state === 'pending') - Number(b.state === 'pending') ||
      nameOf(a.personId).localeCompare(nameOf(b.personId)),
  );
}

// ---------------------------------------------------------------- callables

/** Callable function names (region asia-south1). */
export const MEMBER_CALLABLES = {
  /** Any member except the owner leaves; also someone with own tasks only (KD-103). */
  leaveProject: 'leaveProject',
  /** The owner removes a member, a viewer or someone with own tasks only (KD-103). */
  removeMember: 'removeMember',
  /** The owner makes an active member the owner; the old owner becomes a Member. */
  transferOwnership: 'transferOwnership',
} as const;

export interface LeaveProjectRequest {
  projectId: ProjectId;
}
export interface RemoveMemberRequest {
  projectId: ProjectId;
  personId: PersonId;
  /**
   * "Remove and unassign" (ux-spec 12.10): also remove them from assigneeIds
   * (and responsibleIds) of every live task in the project, credited to the
   * owner; History `assignee_removed` with `meta.reason: 'member_removed'`.
   */
  unassign?: boolean;
}
export interface RemoveMemberResult {
  ok: true;
  /** Tasks they were unassigned from (0 without `unassign`). */
  unassignedCount: number;
}
export interface TransferOwnershipRequest {
  projectId: ProjectId;
  toPersonId: PersonId;
}
export interface MemberCallableResult {
  ok: true;
}

/**
 * Error codes the member callables throw (HttpsError `details.code`), for the
 * app's messages:
 * - `owner_cannot_leave`: transfer ownership first.
 * - `not_owner`: only the owner may do this.
 * - `not_member`: the person is not in this project.
 * - `target_pending`: ownership needs someone who is on Karyavali.
 * - `personal_project`: the Personal project cannot change owner.
 */
export type MemberCallableErrorCode =
  'owner_cannot_leave' | 'not_owner' | 'not_member' | 'target_pending' | 'personal_project';
