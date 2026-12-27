/**
 * KD-94 Approver: the words of a task's row and the choices of the menus (a task's and a
 * project's). Pure: names come from the caller ("You" for the reader).
 */
import {
  approverOf,
  canApproveIn,
  isWaitingForApproval,
  isWaitingForPhoto,
  NO_APPROVER,
  type ProjectForApprover,
  type TaskForApprover,
} from '@karyavali/shared';

import type { ProjectDoc } from '@/data/types';
import type { MemberRow } from '@/features/members/domain/members';
import { fmt } from '@/i18n';

import { APS } from '../approval-strings';
import { PHS } from '../photo-strings';
import { joinNames } from './whatsapp-message';

/** What a finished task waits for, in words: its approver, or the photo (KD-91). */
export function waitingWords(
  task: TaskForApprover,
  project: ProjectForApprover | null | undefined,
): string | null {
  if (isWaitingForApproval(task, project)) return APS.waiting;
  return isWaitingForPhoto(task) ? PHS.waiting : null;
}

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

/** The first group of a project's menu: as the Owner's account says, or nobody. */
export function projectApproverChoices(
  project: ProjectForApprover,
  nameOf: NameOf,
): ApproverChoice[] {
  const account = project.ownerApprover;
  return [
    {
      key: 'inherit',
      value: null,
      label: APS.sameAccount,
      detail: fmt(APS.sameDetail, { name: account ? nameOf(account) : APS.none }),
    },
    { key: 'none', value: NO_APPROVER, label: APS.none, detail: null },
  ];
}

type OwnedProject = Pick<
  ProjectDoc,
  'id' | 'name' | 'ownerId' | 'memberIds' | 'cannotApprove' | 'approver' | 'archived' | 'personal'
>;

/**
 * Who your account can name: the people of the projects you own, you first. Not those who are only
 * Viewers there; someone not on Karyavali yet can be named and approves once they join.
 */
export function accountApproverPeople(
  owned: readonly OwnedProject[],
  viewerId: string,
  person: (personId: string) => { name: string; dormant: boolean },
): ApproverChoice[] {
  const others = [...new Set(owned.flatMap((p) => p.memberIds))]
    .filter((id) => id !== viewerId)
    .map((id) => ({ id, ...person(id) }))
    .filter((p) => p.dormant || owned.some((project) => canApproveIn(project, p.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    { key: viewerId, value: viewerId, label: APS.you, detail: null },
    ...others.map((p) => ({
      key: p.id,
      value: p.id,
      label: p.name,
      detail: p.dormant ? APS.cantDetail : null,
    })),
  ];
}

/** Project names listed in a sentence before it says "4 more". */
const LISTED = 5;

/**
 * Where the person your account names can't approve, so that you do: one line for the projects they
 * are not in and one for those where they are a Viewer or have not joined. Projects with their own
 * choice are left out, and Personal, where nobody can be added.
 */
export function whereCannotApprove(
  owned: readonly OwnedProject[],
  approver: string | null,
  name: string,
): string[] {
  if (!approver) return [];
  const gaps = owned.filter(
    (p) => !p.archived && !p.personal && !p.approver && !canApproveIn(p, approver),
  );
  const line = (template: string, projects: readonly OwnedProject[]) => {
    if (projects.length === 0) return [];
    const names = projects.map((p) => p.name).sort((a, b) => a.localeCompare(b));
    const shown =
      names.length > LISTED
        ? [...names.slice(0, LISTED), fmt(APS.more, { n: names.length - LISTED })]
        : names;
    return [fmt(template, { name, projects: joinNames(shown) })];
  };
  return [
    ...line(
      APS.notIn,
      gaps.filter((p) => !p.memberIds.includes(approver)),
    ),
    ...line(
      APS.cantIn,
      gaps.filter((p) => p.memberIds.includes(approver)),
    ),
  ];
}
