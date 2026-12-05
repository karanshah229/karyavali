import {
  collection,
  deleteDoc,
  doc,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
} from '@react-native-firebase/firestore';

import {
  addGroupPeople,
  buildGroup,
  COL,
  paths,
  removeGroupPerson,
  renameGroup,
  type Group,
  type TimestampLike,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { newId } from './mutations';
import { useLiveQuery } from './subscribe';
import { commit } from './write';

import type { ListState, SyncMeta } from './types';

/**
 * Groups (M3, ux-spec 12A.17): private named sets of people at people/{pid}/groups/{groupId}.
 * Picking a group in T10 adds each person in it at that moment; a group is never a member or an
 * assignee. Builders throw ContractError (empty or long name, over 50 people).
 */

export type GroupDoc = SyncMeta & {
  id: string;
  name: string;
  memberPersonIds: string[];
};

export function toGroupDoc(
  id: string,
  d: Partial<Group<TimestampLike>>,
  meta: SyncMeta,
): GroupDoc | null {
  if (typeof d.name !== 'string') return null;
  return {
    id,
    name: d.name,
    memberPersonIds: Array.isArray(d.memberPersonIds)
      ? d.memberPersonIds.filter((x) => typeof x === 'string')
      : [],
    ...meta,
  };
}

/** My groups, by name (P9, T10 "Groups" section). `enabled: false` = no listener. */
export function useGroups(enabled = true): ListState<GroupDoc> {
  const pid = useAuthStore((s) => s.pid);
  return useLiveQuery(
    pid && enabled ? `groups:${pid}` : null,
    () =>
      query(
        collection(db(), `${paths.person(pid as string)}/${COL.groups}`),
        orderBy('name', 'asc'),
      ),
    (d, meta) => toGroupDoc(d.id, d.data() as Partial<Group<TimestampLike>>, meta),
  );
}

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

/** T10 Group mode "Create". Returns the new group's id. */
export function createGroup(name: string, memberPersonIds: readonly string[]): string {
  const pid = requirePid();
  const data = buildGroup<unknown>({ name, memberPersonIds }, serverTimestamp());
  const id = newId(`${paths.person(pid)}/${COL.groups}`);
  commit(setDoc(doc(db(), paths.group(pid, id)), data as DocumentData), { label: 'New group' });
  return id;
}

/** P10 name field (saves on blur). */
export function renameGroupDoc(groupId: string, name: string): void {
  const pid = requirePid();
  commit(
    updateDoc(doc(db(), paths.group(pid, groupId)), renameGroup<unknown>(name, serverTimestamp())),
    { label: 'Rename group' },
  );
}

/** T10 Group mode "Add" from P10. */
export function addPeopleToGroup(
  group: Pick<GroupDoc, 'id' | 'memberPersonIds'>,
  personIds: readonly string[],
): void {
  const pid = requirePid();
  commit(
    updateDoc(
      doc(db(), paths.group(pid, group.id)),
      addGroupPeople<unknown>(group, personIds, serverTimestamp()),
    ),
    { label: 'Add people' },
  );
}

/** P10 "Remove from group" (no alert). */
export function removePersonFromGroup(
  group: Pick<GroupDoc, 'id' | 'memberPersonIds'>,
  personId: string,
): void {
  const pid = requirePid();
  commit(
    updateDoc(
      doc(db(), paths.group(pid, group.id)),
      removeGroupPerson<unknown>(group, personId, serverTimestamp()),
    ),
    { label: 'Remove from group' },
  );
}

/** "Delete group" (after the alert). People stay in projects and tasks. */
export function deleteGroup(groupId: string): void {
  const pid = requirePid();
  commit(deleteDoc(doc(db(), paths.group(pid, groupId))), { label: 'Delete group' });
}
