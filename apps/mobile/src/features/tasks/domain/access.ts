import { taskAccess, taskPermissions, type Role, type TaskAccess } from '@karyavali/shared';

import type { TaskDoc } from '@/data/types';

/**
 * What the viewer may do on one task (ux-spec 12.1), from their live role and the task's live
 * assignees (E41). Hidden controls follow these flags; rules enforce the same.
 */
export type TaskRights = {
  access: TaskAccess;
  role: Role | null;
  /**
   * Title, notes, dates, priority, tags, subtasks, checklist add/delete, assignees: Owners,
   * Members and assignees of this task or a task above it (KD-77).
   */
  edit: boolean;
  /** Owners and Members only: repeat, cover, attachments of the task, Anyone / Everyone. */
  full: boolean;
  /** Archive, unarchive and delete: as `edit`, on an archived task too. */
  remove: boolean;
  /** Status pill, circle, Move to, own part. */
  changeStatus: boolean;
  tickChecklist: boolean;
  comment: boolean;
  /** Assignees row. */
  manageAssignees: boolean;
  /** Owners and Members: Relations footer, swipe Remove, Add details → Relation. */
  editRelations: boolean;
  /** "Unassign me": every assignee (task-only, Viewers and Members who are assigned). */
  unassignSelf: boolean;
  /** Pass to moveTask / reopen so only my completion entry changes. */
  onlyOwnCompletion: boolean;
  /** Not a member, assigned to it or to a task above it (KD-77): plain breadcrumb (12.4.9). */
  taskOnlyView: boolean;
  /** Not a member, assigned to a task above this one: that one can be opened too (KD-77). */
  inherited: boolean;
  /** On this task only because of `inherited`: can't show it elsewhere, and isn't "here now". */
  inheritedOnly: boolean;
  /** Reads only (e.g. a Viewer who is not assigned): "You can view this task." in place of the composer. */
  viewerReadOnly: boolean;
  isOwner: boolean;
  isAssignee: boolean;
};

export function taskRights(input: {
  role: Role | null;
  task: Pick<TaskDoc, 'assigneeIds' | 'responsibleIds' | 'inheritedIds' | 'archived'>;
  pid: string | null;
}): TaskRights {
  const { role, task, pid } = input;
  const access = pid ? taskAccess(role, task, pid) : 'none';
  const perms = taskPermissions(access);
  const isAssignee = !!pid && (task.assigneeIds ?? []).includes(pid);
  const inherited = !!pid && role === null && (task.inheritedIds ?? []).includes(pid);
  // Archived tasks are read-only for everyone until unarchived (A10).
  const live = !task.archived;
  return {
    access,
    role,
    edit: perms.edit && live,
    full: perms.full && live,
    remove: perms.edit,
    changeStatus: perms.changeStatus && live,
    tickChecklist: perms.tickChecklist && live,
    comment: perms.comment,
    manageAssignees: perms.edit && live,
    editRelations: perms.full && live,
    unassignSelf: isAssignee,
    onlyOwnCompletion: perms.onlyOwnCompletion,
    taskOnlyView: role === null && access === 'task_only',
    inherited,
    inheritedOnly: inherited && !isAssignee && !(task.responsibleIds ?? []).includes(pid as string),
    viewerReadOnly: access === 'read',
    isOwner: role === 'owner',
    isAssignee,
  };
}
