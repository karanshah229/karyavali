import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type FieldValue,
} from '@react-native-firebase/firestore';
import * as React from 'react';

import {
  buildMember,
  changeMemberRole,
  COL,
  MEMBER_CALLABLES,
  paths,
  projectPermissions,
  type LeaveProjectRequest,
  type Member,
  type MemberCallableResult,
  type PersonId,
  type PersonState,
  type ProjectAuditEvent,
  type ProjectCard,
  type ProjectPermissions,
  type RemoveMemberRequest,
  type Role,
  type TimestampLike,
  type TransferOwnershipRequest,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { runMemberCall } from './member-ops';
import { useLiveDoc, useLiveQuery } from './subscribe';
import { commit } from './write';

import type { DocState, ListState, ProjectDoc, SyncMeta } from './types';

/**
 * Members, project cards and project History (M2a: J12, J13, T10 "Add to project").
 *
 * - Adding people and changing roles are plain Firestore writes (offline-first, `commit`).
 * - Leave and remove are callables (History needs the actor; remove can unassign). They run
 *   through `runMemberCall`, which keeps them pending while offline and retries when the phone
 *   is back online (ux-spec 12.10: "work offline and queue like any write").
 * - Transfer ownership needs a connection (A41): `transferOwnership` is awaited by the screen.
 */

const usePid = () => useAuthStore((s) => s.pid);

// ---------- view models ----------

export type MemberDoc = Member<TimestampLike> & SyncMeta & { personId: PersonId };
export type ProjectCardDoc = ProjectCard<TimestampLike> & SyncMeta & { id: string };
export type ProjectHistoryEvent = ProjectAuditEvent<TimestampLike> & { id: string };

export function toMemberDoc(
  personId: string,
  data: Partial<Member<TimestampLike>>,
  meta: SyncMeta,
): MemberDoc {
  return {
    ...(data as Member<TimestampLike>),
    personId,
    role: data.role === 'owner' || data.role === 'viewer' ? data.role : 'member',
    state: data.state === 'pending' ? 'pending' : 'active',
    addedBy: data.addedBy ?? '',
    via: data.via ?? 'invite',
    pending: meta.pending,
    fromCache: meta.fromCache,
  };
}

export function toProjectCardDoc(
  id: string,
  data: Partial<ProjectCard<TimestampLike>>,
  meta: SyncMeta,
): ProjectCardDoc {
  return {
    ...(data as ProjectCard<TimestampLike>),
    id,
    name: data.name ?? '',
    key: data.key ?? '',
    color: data.color ?? null,
    avatar: data.avatar ?? null,
    columns: data.columns ?? [],
    tags: data.tags ?? {},
    deletedColumns: data.deletedColumns ?? {},
    archived: data.archived === true,
    personal: data.personal === true || id.startsWith('personal_'),
    ownerId: data.ownerId ?? '',
    memberIds: data.memberIds ?? [],
    taskAccessIds: data.taskAccessIds ?? [],
    accessIds: data.accessIds ?? [],
    pending: meta.pending,
    fromCache: meta.fromCache,
  };
}

// ---------- read hooks ----------

/** J12: every member doc of a project (members only can read it). */
export function useMembers(projectId: string | null | undefined): ListState<MemberDoc> {
  return useLiveQuery(
    projectId ? `members:${projectId}` : null,
    () => collection(db(), `${paths.project(projectId as string)}/${COL.members}`),
    (d, meta) => toMemberDoc(d.id, d.data() as Partial<Member<TimestampLike>>, meta),
  );
}

/** My own member doc (role), live: rights change while a screen is open (12.1, E41). */
export function useMyMembership(projectId: string | null | undefined): DocState<MemberDoc> {
  const pid = usePid();
  return useLiveDoc(
    projectId && pid ? `member:${projectId}/${pid}` : null,
    () => doc(db(), paths.member(projectId as string, pid as string)),
    (d, meta) => toMemberDoc(d.id, (d.data() ?? {}) as Partial<Member<TimestampLike>>, meta),
  );
}

/** One project card (task-only people read this instead of the project, E13). */
export function useProjectCard(projectId: string | null | undefined): DocState<ProjectCardDoc> {
  return useLiveDoc(
    projectId ? `card:${projectId}` : null,
    () => doc(db(), paths.projectCard(projectId as string)),
    (d, meta) =>
      toProjectCardDoc(d.id, (d.data() ?? {}) as Partial<ProjectCard<TimestampLike>>, meta),
  );
}

/** Cards of every project where I can see a task (PROJECT_QUERIES.cards). */
export function useProjectCards(): ListState<ProjectCardDoc> {
  const pid = usePid();
  return useLiveQuery(
    pid ? `cards:${pid}` : null,
    () => query(collection(db(), COL.projectCards), where('accessIds', 'array-contains', pid)),
    (d, meta) => toProjectCardDoc(d.id, d.data() as Partial<ProjectCard<TimestampLike>>, meta),
  );
}

/** Project History (membership events), newest first; `max` for the J12 preview. */
export function useProjectHistory(
  projectId: string | null | undefined,
  max?: number,
): ListState<ProjectHistoryEvent> {
  return useLiveQuery(
    projectId ? `project-history:${projectId}:${max ?? 'all'}` : null,
    () => {
      const base = query(
        collection(db(), `${paths.project(projectId as string)}/${COL.audit}`),
        orderBy('at', 'desc'),
      );
      return max ? query(base, limit(max)) : base;
    },
    (d) => ({ ...(d.data() as ProjectAuditEvent<TimestampLike>), id: d.id }),
  );
}

/** My role from the project owner and my member doc (null = not a member). */
export function roleOf(
  pid: string | null | undefined,
  project: Pick<ProjectDoc, 'ownerId'> | null | undefined,
  membership: Pick<MemberDoc, 'role'> | null | undefined,
): Role | null {
  if (!pid || !project) return null;
  if (project.ownerId === pid) return 'owner';
  return membership?.role ?? null;
}

/** My role and permissions in a project, live. */
export function useProjectRole(project: ProjectDoc | null | undefined): {
  role: Role | null;
  permissions: ProjectPermissions;
  loading: boolean;
} {
  const pid = usePid();
  const isOwner = !!project && !!pid && project.ownerId === pid;
  // The owner never needs the member doc; others read their own.
  const membership = useMyMembership(project && !isOwner ? project.id : null);
  return React.useMemo(() => {
    const role = roleOf(pid, project, membership.data);
    return {
      role,
      permissions: projectPermissions(role, { personal: project?.personal === true }),
      loading: !!project && !isOwner && membership.loading,
    };
  }, [pid, project, membership.data, membership.loading, isOwner]);
}

const NO_ROLES: ReadonlyMap<string, Role> = new Map();

/**
 * My role in many projects at once (KD-48: tasks of several projects selected together). Listens
 * only while `enabled`; the projects I own need no read. A role that hasn't arrived is missing
 * from the map.
 */
export function useMyRoles(
  projects: readonly Pick<ProjectDoc, 'id' | 'ownerId'>[],
  enabled: boolean,
): ReadonlyMap<string, Role> {
  const pid = usePid();
  const [read, setRead] = React.useState(NO_ROLES);
  const others = projects
    .filter((p) => p.ownerId !== pid)
    .map((p) => p.id)
    .sort()
    .join('|');
  React.useEffect(() => {
    if (!enabled || !pid || !others) return;
    const stops = others.split('|').map((projectId) =>
      onSnapshot(
        doc(db(), paths.member(projectId, pid)),
        (snap) => {
          const data = snap.data() as Partial<Member<TimestampLike>> | undefined;
          if (!data) return;
          const { role } = toMemberDoc(pid, data, { pending: false, fromCache: false });
          setRead((m) => (m.get(projectId) === role ? m : new Map(m).set(projectId, role)));
        },
        () => undefined,
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [enabled, pid, others]);
  return React.useMemo(() => {
    const roles = new Map(read);
    for (const p of projects) if (p.ownerId === pid) roles.set(p.id, 'owner');
    return roles;
  }, [read, projects, pid]);
}

// ---------- writes ----------

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

const now = (): FieldValue => serverTimestamp();

export type NewMember = { personId: PersonId; personState: PersonState };

/** Owner adds people with one role (T10 "Add to project"). One batch, offline-first. */
export function addMembers(
  projectId: string,
  people: readonly NewMember[],
  role: Exclude<Role, 'owner'>,
): void {
  const pid = requirePid();
  const batch = writeBatch(db());
  for (const person of people) {
    if (person.personId === pid) continue;
    batch.set(
      doc(db(), paths.member(projectId, person.personId)),
      buildMember({ ...person, role, addedBy: pid, via: 'invite' }, now()),
    );
  }
  commit(batch.commit(), { label: 'Add people', projectId });
}

/** Owner switches someone between Member and Viewer (takes effect at once). */
export function setMemberRole(
  projectId: string,
  personId: string,
  role: Exclude<Role, 'owner'>,
): void {
  const pid = requirePid();
  commit(
    updateDoc(doc(db(), paths.member(projectId, personId)), changeMemberRole(pid, role, now())),
    {
      label: `Change role:${personId}:${role}`,
      projectId,
    },
  );
}

// ---------- callables ----------

/**
 * Remove request with the "Remove and unassign" choice.
 * TODO(backend-m2): `unassign` is not in shared `RemoveMemberRequest` yet (E27 needs it).
 */
export type RemoveMemberCall = RemoveMemberRequest & { unassign?: boolean };

async function call<Req>(name: string, data: Req): Promise<MemberCallableResult> {
  // Required on first use, so screens and tests that never call a function skip the native module.
  /* eslint-disable @typescript-eslint/no-require-imports -- lazy native module, see above. */
  const { httpsCallable } =
    require('@react-native-firebase/functions') as typeof import('@react-native-firebase/functions');
  const { functions } = require('@/lib/firebase') as typeof import('@/lib/firebase');
  /* eslint-enable @typescript-eslint/no-require-imports */
  const fn = httpsCallable<Req, MemberCallableResult>(functions(), name);
  return (await fn(data)).data;
}

export const memberCallables = {
  leaveProject: (req: LeaveProjectRequest) => call(MEMBER_CALLABLES.leaveProject, req),
  removeMember: (req: RemoveMemberCall) => call(MEMBER_CALLABLES.removeMember, req),
  transferOwnership: (req: TransferOwnershipRequest) =>
    call(MEMBER_CALLABLES.transferOwnership, req),
};

/** Owner removes someone (queued while offline; "Remove and unassign" with `unassign`). */
export function removeMember(projectId: string, personId: string, unassign: boolean): void {
  runMemberCall({ key: `remove:${projectId}/${personId}`, projectId, personId }, () =>
    memberCallables.removeMember({ projectId, personId, unassign }),
  );
}

/** Member or Viewer leaves (queued while offline). */
export function leaveProject(projectId: string): void {
  const pid = requirePid();
  runMemberCall({ key: `leave:${projectId}`, projectId, personId: pid }, () =>
    memberCallables.leaveProject({ projectId }),
  );
}

/** Online only (A41): the screen awaits it and shows the error. */
export function transferOwnership(projectId: string, toPersonId: string): Promise<unknown> {
  return memberCallables.transferOwnership({ projectId, toPersonId });
}

export {
  callableErrorCode,
  isNetworkError,
  opsByPerson,
  retryMemberOp,
  runMemberCall,
  useMemberOps,
  type MemberOp,
} from './member-ops';
