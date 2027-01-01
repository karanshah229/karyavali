/**
 * Pure J12 Members logic (ux-spec 12.10): row order, row menus, leave outcome, task counts.
 * No React, no Firebase: unit-tested directly.
 */
import type { Role } from '@karyavali/shared';

export type MemberLike = { personId: string; role: Role; state: 'active' | 'pending' };

export type MemberRow = {
  personId: string;
  role: Role;
  pending: boolean;
  name: string;
  isYou: boolean;
};

/** Someone with own tasks only (KD-103). `removed`: not in the project any more, but still assigned. */
export type TaskOnlyRow = { personId: string; name: string; taskCount: number; removed: boolean };

const RANK: Record<Role, number> = { owner: 1, member: 2, viewer: 3 };

/** "You first, then Owner, Members, Viewers, Pending; A–Z within each." */
export function buildMemberRows(
  members: readonly MemberLike[],
  viewerId: string | null,
  nameOf: (personId: string) => string,
): MemberRow[] {
  const rank = (m: MemberLike) =>
    m.personId === viewerId ? 0 : m.state === 'pending' ? 4 : RANK[m.role];
  return [...members]
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        nameOf(a.personId).localeCompare(nameOf(b.personId), undefined, { sensitivity: 'base' }),
    )
    .map((m) => ({
      personId: m.personId,
      role: m.role,
      pending: m.state === 'pending',
      name: nameOf(m.personId),
      isYou: m.personId === viewerId,
    }));
}

/** Open tasks per assignee (live tasks of the project). */
export function assignmentCounts(
  tasks: readonly { assigneeIds?: readonly string[] | null; deletedAt?: unknown }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of tasks) {
    if (t.deletedAt) continue;
    for (const id of t.assigneeIds ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * People with own tasks only: who is in the project that way (card `taskPeopleIds`, also without a
 * task), then who was removed and still has tasks. Someone assigned a moment ago is in, before the
 * card says so: only the card's `taskAccessIds` without `taskPeopleIds` means removed. A server from
 * before KD-103 writes no `taskPeopleIds`: then everyone with a task, and nobody can be removed.
 */
export function buildTaskOnlyRows(
  card: { taskAccessIds: readonly string[]; taskPeopleIds?: readonly string[] } | null,
  memberIds: readonly string[],
  counts: ReadonlyMap<string, number>,
  nameOf: (personId: string) => string,
): TaskOnlyRow[] {
  const members = new Set(memberIds);
  const people = card?.taskPeopleIds;
  const ids = new Set([...(people ?? []), ...counts.keys()]);
  return [...ids]
    .filter((id) => !members.has(id) && (people?.includes(id) || (counts.get(id) ?? 0) > 0))
    .map((id) => ({
      personId: id,
      name: nameOf(id),
      taskCount: counts.get(id) ?? 0,
      removed: !!people && !people.includes(id) && !!card?.taskAccessIds.includes(id),
    }))
    .sort(
      (a, b) =>
        Number(a.removed) - Number(b.removed) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
}

export type RowMenuItem =
  | 'role-member'
  | 'role-viewer'
  | 'remove'
  | 'send-invite'
  | 'add-member'
  | 'add-viewer'
  | 'show-tasks';

/**
 * Row menus (12.10 table). Empty = the row has no menu. Your own row has none: Leave project
 * lives in Project settings › Danger (F-5o).
 */
export function memberRowMenu(viewerRole: Role | null, row: MemberRow): RowMenuItem[] {
  if (row.isYou) return [];
  if (viewerRole !== 'owner' || row.role === 'owner') return [];
  return row.pending
    ? ['role-member', 'role-viewer', 'send-invite', 'remove']
    : ['role-member', 'role-viewer', 'remove'];
}

/** `removable`: the server knows who is in with own tasks only (KD-103). */
export function taskOnlyRowMenu(
  viewerRole: Role | null,
  row: Pick<TaskOnlyRow, 'taskCount' | 'removed'>,
  removable: boolean,
): RowMenuItem[] {
  const show: RowMenuItem[] = row.taskCount > 0 ? ['show-tasks'] : [];
  if (viewerRole !== 'owner') return show;
  const remove: RowMenuItem[] = removable && !row.removed ? ['remove'] : [];
  return ['add-member', 'add-viewer', ...show, ...remove];
}

export type LeaveOutcome = 'confirm' | 'transfer-first' | 'alone';

/**
 * Which Leave alert to show (12.10, J5 Danger): a Member or Viewer confirms; an Owner with others
 * transfers ownership first; an Owner who is the last member adds someone first (F-7b).
 */
export function leaveOutcome(role: Role | null, members: readonly MemberLike[], viewerId: string) {
  if (role !== 'owner') return 'confirm' as const;
  return members.some((m) => m.personId !== viewerId)
    ? ('transfer-first' as const)
    : ('alone' as const);
}

/** Owner can transfer to active people other than themselves (pending people are not listed). */
export function transferCandidates<T extends MemberLike>(
  members: readonly T[],
  viewerId: string,
): T[] {
  return members.filter((m) => m.personId !== viewerId && m.state === 'active');
}

/** Facepile: at most 3 faces, "+n" for the rest. */
export function facepile<T>(people: readonly T[], max = 3): { shown: T[]; more: number } {
  return { shown: people.slice(0, max), more: Math.max(0, people.length - max) };
}
