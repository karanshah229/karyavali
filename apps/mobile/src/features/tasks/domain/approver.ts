/**
 * KD-94 Approver: the words of a task's row and the choices of the menus (a task's and a
 * project's). Pure: names come from the caller ("You" for the reader).
 */
import {
  approverOf,
  canApproveIn,
  isWaitingForApproval,
  NO_APPROVER,
  type ProjectForApprover,
  type TaskForApprover,
} from '@karyavali/shared';

import type { MemberRow } from '@/features/members/domain/members';
import { fmt } from '@/i18n';

import { APS } from '../approval-strings';

export type ApproverChoice = {
  /** 'inherit', 'none' or the personId. */
  key: string;
  /** Null: "Same as the project". */
  value: string | null;
  label: string;
  detail: string | null;
};

type NameOf = (personId: string) => string;

/** Owner and Members, you first. Viewers can't approve; pending people can once they join. */
export function approverPeople(rows: readonly MemberRow[]): ApproverChoice[] {
  return rows
    .filter((r) => r.role !== 'viewer')
    .map((r) => ({
      key: r.personId,
      value: r.personId,
      label: r.isYou ? APS.you : r.name,
      detail: r.pending ? APS.cantDetail : null,
    }));
}

/** The first group of a task's menu: as the project says, or nobody. */
export function taskApproverChoices(
  project: ProjectForApprover | null,
  nameOf: NameOf,
): ApproverChoice[] {
  const above = approverOf(null, project)?.personId;
  return [
    {
      key: 'inherit',
      value: null,
      label: APS.same,
      detail: fmt(APS.sameDetail, { name: above ? nameOf(above) : APS.none }),
    },
    { key: 'none', value: NO_APPROVER, label: APS.none, detail: null },
  ];
}

/** The task's row, or null when there is nothing to say (no approver on any level). */
export function approverRow(
  task: TaskForApprover,
  project: ProjectForApprover | null,
  viewerId: string | null,
  nameOf: NameOf,
): { value: string; note: string | null } | null {
  const named = approverOf(task, project);
  if (!named) return task.approver === NO_APPROVER ? { value: APS.none, note: null } : null;
  const name = nameOf(named.personId);
  const value = named.level === 'task' ? name : fmt(APS.fromProject, { name });
  if (!project || canApproveIn(project, named.personId)) return { value, note: null };
  const owner = project.ownerId ?? '';
  return {
    value,
    note:
      owner === viewerId
        ? fmt(APS.cantYou, { name })
        : fmt(APS.cant, { name, owner: nameOf(owner) }),
  };
}

/** Tasks that wait now and would be done at once with the approver changed. */
export function finishedBy<T extends TaskForApprover>(
  tasks: readonly T[],
  project: ProjectForApprover | null,
  change: (task: T) => { task: TaskForApprover; project: ProjectForApprover | null },
): number {
  return tasks.filter((t) => {
    if (!isWaitingForApproval(t, project)) return false;
    const next = change(t);
    return approverOf(next.task, next.project) === null;
  }).length;
}
