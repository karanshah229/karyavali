/**
 * Delete account (KD-36): the plan for a person and carrying it out. Every
 * step can run again (a retry after a partial failure finishes the rest), and
 * the Auth user is deleted only when every step before it succeeded, so the
 * person can simply try again. See packages/shared/src/account.ts.
 */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  COL,
  computeResponsibleIds,
  planAccountDeletion,
  relationDocId,
  type DeleteAccountPlan,
  type PlanMember,
  type PlanProject,
  type ServerWriteStamp,
} from '@karyavali/shared';
import { ownerApproverField, replaceDeletedApprover } from '../approval/account';
import { replaceTaskApprover } from '../approval/service';
import { recomputeBlockers } from '../collab/service';
import { eraseTaskPerson } from '../collab/task-people';
import { recountMirrors, refreshMirrorsOfProject } from '../mirrors/service';
import { notifyProjectEvent } from '../notify/triggers';
import { PROJECT_DELETING_FIELD, projectGoing } from './going';

export { PROJECT_DELETING_FIELD, projectGoing };

const BATCH = 400;

/** serverWrite.reason on tasks unassigned by a deletion: no rules, no notifications. */
export const ACCOUNT_DELETED_REASON = 'account_deleted';

/** projectGoing for a project id (one read; used only for hard deletes). */
export async function projectGoingById(db: Firestore, projectId: string): Promise<boolean> {
  const snap = await db.collection(COL.projects).doc(projectId).get();
  return projectGoing(snap.data() ?? null);
}

/** The person's files in Storage (outside task attachments). */
export function personStoragePrefixes(pid: string): string[] {
  return [`avatars/${pid}/`, `imports/${pid}/`, `exports/${pid}/`];
}

export interface AccountDeps {
  db: Firestore;
  /** Deletes every Storage object under the prefix. */
  deleteFiles(prefix: string): Promise<void>;
  /** Deletes the Auth user (a missing user is fine). */
  deleteAuthUser(uid: string): Promise<void>;
  /** phoneKey of a number (HMAC with the server secret). */
  phoneKeyOf(e164: string): string;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function roleOf(v: unknown): PlanMember['role'] {
  return v === 'owner' || v === 'viewer' ? v : 'member';
}

function ms(v: unknown): number | null {
  return v instanceof Timestamp ? v.toMillis() : null;
}

interface LoadedPlan {
  plan: DeleteAccountPlan;
  /** Live tasks to unassign: refs outside the projects being deleted. */
  assigned: DocumentReference[];
}

/** The plan from the projects the person is in and the tasks they are assigned to. */
export async function loadPlan(db: Firestore, pid: string): Promise<LoadedPlan> {
  const projectsCol = db.collection(COL.projects);
  const [memberOf, personal] = await Promise.all([
    projectsCol.where('memberIds', 'array-contains', pid).get(),
    projectsCol.doc(`personal_${pid}`).get(),
  ]);
  const docs = new Map<string, DocumentSnapshot>(memberOf.docs.map((d) => [d.id, d]));
  if (personal.exists && !docs.has(personal.id)) docs.set(personal.id, personal);
  const projects: PlanProject[] = [];
  for (const d of docs.values()) {
    const members = await d.ref.collection(COL.members).get();
    projects.push({
      projectId: d.id,
      name: typeof d.get('name') === 'string' ? (d.get('name') as string) : '',
      personal: d.get('personal') === true || d.id === `personal_${pid}`,
      ownerId: typeof d.get('ownerId') === 'string' ? (d.get('ownerId') as string) : null,
      members: members.docs.map((m): PlanMember => ({
        personId: m.id,
        role: roleOf(m.get('role')),
        state: m.get('state') === 'pending' ? 'pending' : 'active',
        addedAtMs: ms(m.get('addedAt')),
      })),
    });
  }
  const draft = planAccountDeletion(pid, projects);
  const deleting = new Set(draft.deleteProjects.map((p) => p.projectId));
  const tasks = await db
    .collectionGroup(COL.tasks)
    .where('assigneeIds', 'array-contains', pid)
    .where('deletedAt', '==', null)
    .get();
  const assigned = tasks.docs
    .filter((d) => d.get('kind') !== 'mirror' && d.get('movedTo') == null)
    .filter((d) => !deleting.has(d.ref.parent.parent?.id ?? ''))
    .map((d) => d.ref);
  return { plan: { ...draft, assignedTaskCount: assigned.length }, assigned };
}

function memberRef(db: Firestore, projectId: string, pid: string) {
  return db.collection(COL.projects).doc(projectId).collection(COL.members).doc(pid);
}

function projectAudit(
  db: Firestore,
  projectId: string,
  id: string,
  pid: string,
  type: 'member_left' | 'owner_transferred',
  values: { field: string; old: unknown; new: unknown; meta: Record<string, unknown> },
) {
  return {
    ref: db.collection(COL.projects).doc(projectId).collection(COL.audit).doc(id),
    data: {
      type,
      ...values,
      actorId: pid,
      actorKind: 'user',
      at: FieldValue.serverTimestamp(),
    },
  };
}

/**
 * Leave a shared project, handing it to `toPersonId` first when the person owns
 * it. History: "made {name} the Owner" and "left" (deterministic ids, so a retry
 * writes them once). Returns false when they had already left.
 */
async function leave(
  db: Firestore,
  pid: string,
  projectId: string,
  toPersonId: string | null,
): Promise<boolean> {
  const projectRef = db.collection(COL.projects).doc(projectId);
  // KD-94: the Owner takes their place as approver. The tasks first: a second try finds the rest.
  const owner = toPersonId ?? ((await projectRef.get()).get('ownerId') as unknown);
  if (typeof owner === 'string' && owner !== pid)
    await replaceTaskApprover(db, projectId, pid, owner);
  const left = await db.runTransaction(async (tx) => {
    const [project, me, target] = await Promise.all([
      tx.get(projectRef),
      tx.get(memberRef(db, projectId, pid)),
      toPersonId ? tx.get(memberRef(db, projectId, toPersonId)) : Promise.resolve(null),
    ]);
    if (!project.exists || !me.exists) return false;
    const owns = project.get('ownerId') === pid || me.get('role') === 'owner';
    // KD-94: "Same as my account" now means the new Owner's.
    const approver = owns && toPersonId ? await ownerApproverField(db, tx, toPersonId) : {};
    if (owns) {
      if (!target?.exists || target.get('state') !== 'active' || !toPersonId)
        throw new Error(`no one to take over ${projectId}`);
      const now = FieldValue.serverTimestamp();
      tx.update(projectRef, {
        ownerId: toPersonId,
        ...approver,
        lastModifiedBy: pid,
        updatedAt: now,
      });
      tx.update(target.ref, { role: 'owner', lastModifiedBy: pid, updatedAt: now });
      const handed = projectAudit(db, projectId, `account_owner_${pid}`, pid, 'owner_transferred', {
        field: 'ownerId',
        old: pid,
        new: toPersonId,
        meta: { fromPersonId: pid, toPersonId, reason: ACCOUNT_DELETED_REASON },
      });
      tx.set(handed.ref, handed.data);
    }
    if (project.get('approver') === pid)
      tx.update(projectRef, { approver: owns ? toPersonId : (project.get('ownerId') as string) });
    tx.delete(me.ref);
    const gone = projectAudit(db, projectId, `account_left_${pid}`, pid, 'member_left', {
      field: 'members',
      old: pid,
      new: null,
      meta: { personId: pid, role: (me.get('role') as unknown) ?? null },
    });
    tx.set(gone.ref, gone.data);
    return true;
  });
  if (!left) return false;
  const ownerId = (await projectRef.get()).get('ownerId') as unknown;
  if (toPersonId)
    await notifyProjectEvent(db, {
      eventKey: `account_owner_${projectId}_${pid}`,
      type: 'owner_transferred',
      projectId,
      recipientId: toPersonId,
      actorId: pid,
    });
  else if (typeof ownerId === 'string')
    await notifyProjectEvent(db, {
      eventKey: `account_left_${projectId}_${pid}`,
      type: 'member_left',
      projectId,
      recipientId: ownerId,
      actorId: pid,
    });
  return true;
}

/** Take the person off these tasks ("unassigned themselves" in History; no rules, no pushes). */
async function unassign(db: Firestore, pid: string, refs: DocumentReference[]): Promise<number> {
  let n = 0;
  const stamp: ServerWriteStamp = {
    kind: 'bulk',
    id: `${ACCOUNT_DELETED_REASON}_${pid}`,
    reason: ACCOUNT_DELETED_REASON,
  };
  for (let i = 0; i < refs.length; i += BATCH) {
    const snaps = await db.getAll(...refs.slice(i, i + BATCH));
    const batch = db.batch();
    let writes = 0;
    for (const s of snaps) {
      const assignees = strings(s.get('assigneeIds'));
      if (!s.exists || !assignees.includes(pid)) continue;
      const left = assignees.filter((id) => id !== pid);
      const creator = s.get('creatorId') as unknown;
      const update: Record<string, unknown> = {
        assigneeIds: left,
        responsibleIds: computeResponsibleIds(left, typeof creator === 'string' ? creator : null),
        lastModifiedBy: pid,
        updatedAt: FieldValue.serverTimestamp(),
        serverWrite: stamp,
      };
      const doneBy = (s.get('completion.doneBy') ?? {}) as Record<string, unknown>;
      if (pid in doneBy) update[`completion.doneBy.${pid}`] = FieldValue.delete();
      const photos = (s.get('completion.photos') ?? {}) as Record<string, unknown>;
      if (pid in photos) update[`completion.photos.${pid}`] = FieldValue.delete();
      batch.update(s.ref, update);
      writes++;
    }
    if (writes) await batch.commit();
    n += writes;
  }
  return n;
}

/** Take the person out of other people's Groups. */
async function leaveGroups(db: Firestore, pid: string): Promise<number> {
  const snap = await db
    .collectionGroup(COL.groups)
    .where('memberPersonIds', 'array-contains', pid)
    .get();
  let n = 0;
  for (const g of snap.docs) {
    if (g.ref.parent.parent?.id === pid) continue; // their own, deleted with them
    await g.ref.update({
      memberPersonIds: strings(g.get('memberPersonIds')).filter((id) => id !== pid),
      updatedAt: FieldValue.serverTimestamp(),
    });
    n++;
  }
  return n;
}

/**
 * Delete a project with everything in it. Linked tasks elsewhere that show its
 * tasks stop updating; Relations to its tasks are removed from the other side;
 * originals of its own Linked tasks are recounted.
 */
async function deleteProject(deps: AccountDeps, pid: string, projectId: string): Promise<number> {
  const { db } = deps;
  const projectRef = db.collection(COL.projects).doc(projectId);
  const project = await projectRef.get();
  if (project.exists && project.get(PROJECT_DELETING_FIELD) == null)
    await projectRef.update({ [PROJECT_DELETING_FIELD]: FieldValue.serverTimestamp() });

  const tasks = await projectRef.collection(COL.tasks).get();
  const inverse: { ref: DocumentReference; other: { projectId: string; taskId: string } }[] = [];
  const sources = new Map<string, { projectId: string; taskId: string }>();
  for (const t of tasks.docs) {
    const src = t.get('source') as { projectId?: unknown; taskId?: unknown } | undefined;
    if (
      t.get('kind') === 'mirror' &&
      typeof src?.projectId === 'string' &&
      typeof src.taskId === 'string'
    )
      sources.set(`${src.projectId}/${src.taskId}`, {
        projectId: src.projectId,
        taskId: src.taskId,
      });
    const links = await t.ref.collection(COL.links).get();
    for (const l of links.docs) {
      const otherProjectId = l.get('otherProjectId') as unknown;
      const otherTaskId = l.get('otherTaskId') as unknown;
      if (typeof otherProjectId !== 'string' || typeof otherTaskId !== 'string') continue;
      if (otherProjectId === projectId) continue;
      inverse.push({
        ref: db
          .collection(COL.projects)
          .doc(otherProjectId)
          .collection(COL.tasks)
          .doc(otherTaskId)
          .collection(COL.links)
          .doc(relationDocId(projectId, t.id)),
        other: { projectId: otherProjectId, taskId: otherTaskId },
      });
    }
  }

  // Files first: if that fails the project is still there, so a retry finds it again.
  await deps.deleteFiles(`attachments/${projectId}/`);
  await db.recursiveDelete(projectRef);
  await db.collection(COL.projectCards).doc(projectId).delete();

  // The other side of cross-project Relations (an Admin hard delete: onRelationWrite ignores it).
  for (const i of inverse) {
    await i.ref.delete();
    await recomputeBlockers(db, i.other);
  }
  await refreshMirrorsOfProject(db, projectId, null, `account_${pid}_${projectId}`);
  for (const s of sources.values()) await recountMirrors(db, s);
  return tasks.size;
}

/** Delete the person's own data: people/{pid} with everything under it, the public projection, the phone index. */
async function deletePerson(
  deps: AccountDeps,
  pid: string,
  authPhone: string | null,
): Promise<number> {
  const { db } = deps;
  const personRef = db.collection(COL.people).doc(pid);
  const person = await personRef.get();
  const keys = new Set<string>();
  const stored = person.get('phoneKey') as unknown;
  if (typeof stored === 'string' && stored) keys.add(stored);
  const phones = [person.get('phoneE164') as unknown, authPhone];
  for (const p of phones) if (typeof p === 'string' && p) keys.add(deps.phoneKeyOf(p));
  for (const prefix of personStoragePrefixes(pid)) await deps.deleteFiles(prefix);
  await db.recursiveDelete(personRef);
  await db.collection(COL.peoplePublic).doc(pid).delete();
  let n = 0;
  for (const k of keys) {
    const ref = db.collection(COL.phoneKeys).doc(k);
    const snap = await ref.get();
    if (snap.exists && snap.get('personId') === pid) {
      await ref.delete();
      n++;
    }
  }
  return n;
}

export class AccountDeletionError extends Error {
  constructor(readonly failed: string[]) {
    super(`Some of the account could not be deleted: ${failed.join(', ')}`);
  }
}

/**
 * Carry out the plan. Throws AccountDeletionError (before the Auth user is
 * deleted) when any step failed; running it again finishes the rest.
 */
export async function deleteAccount(
  deps: AccountDeps,
  caller: { pid: string; uid: string; phone: string | null },
): Promise<{ plan: DeleteAccountPlan; deleted: Record<string, number> }> {
  const { db } = deps;
  const { pid } = caller;
  const { plan, assigned } = await loadPlan(db, pid);
  const deleted = {
    projects: 0,
    tasksInDeletedProjects: 0,
    handedOver: 0,
    left: 0,
    unassigned: 0,
    groups: 0,
    phoneKeys: 0,
  } satisfies Record<string, number>;
  const failed: string[] = [];
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      failed.push(name);
      logger.error('deleteAccount step failed', { pid, step: name, error: String(err) });
    }
  };

  // First: who takes over a project may have named this person on their account.
  await step('approver settings', async () => {
    await replaceDeletedApprover(db, pid);
  });
  for (const p of plan.handOver)
    await step(`hand over ${p.projectId}`, async () => {
      if (await leave(db, pid, p.projectId, p.toPersonId)) deleted.handedOver++;
    });
  for (const p of plan.leaveProjects)
    await step(`leave ${p.projectId}`, async () => {
      if (await leave(db, pid, p.projectId, null)) deleted.left++;
    });
  await step('unassign', async () => {
    deleted.unassigned = await unassign(db, pid, assigned);
  });
  // KD-103: projects they are in with own tasks only.
  await step('projects with own tasks only', async () => {
    await eraseTaskPerson(db, pid);
  });
  await step('groups', async () => {
    deleted.groups = await leaveGroups(db, pid);
  });
  for (const p of plan.deleteProjects)
    await step(`delete ${p.projectId}`, async () => {
      deleted.tasksInDeletedProjects += await deleteProject(deps, pid, p.projectId);
      deleted.projects++;
    });
  // Their own data last among the Firestore steps: a failure above leaves it
  // in place, so the app still works and "Delete account" can run again.
  if (failed.length === 0)
    await step('person', async () => {
      deleted.phoneKeys = await deletePerson(deps, pid, caller.phone);
      // An assignment event on its way may have taken them in again meanwhile; from now on none can.
      await eraseTaskPerson(db, pid);
    });
  if (failed.length > 0) throw new AccountDeletionError(failed);

  await deps.deleteAuthUser(caller.uid);
  logger.info('account deleted', { pid, deleted });
  return { plan, deleted };
}
