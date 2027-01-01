import { logger } from 'firebase-functions';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  COL,
  paths,
  type MemberCallableErrorCode,
  type ProjectAuditEventType,
} from '@karyavali/shared';
import { diffMember } from '../audit/diff';
import { writeAuditEvents, writeProjectAuditEvents } from '../audit/service';
import { projectGoing } from '../account/service';
import { ownerApproverField } from '../approval/account';
import { db } from '../lib/admin';
import { retried, Steps } from '../lib/events';
import { approves, syncMemberIds } from '../projects/service';
import { syncTaskAccess, unassignEverywhere } from '../collab/service';
import { assignedHere, prepareTakeOut } from '../collab/task-people';
import { notifyMemberWrite, notifyProjectEvent } from '../notify/triggers';
import { requirePid } from './people';
import { publicNames } from '../notify/service';
import { pauseRulesFor } from '../automation/service';

/**
 * Member doc writes:
 * 1. projects/{p}.memberIds = ids in members/ (rules and queries use it);
 * 2. a pending member whose person is already on Karyavali becomes active;
 * 3. project History (added, role changed, joined); "Add as a Member"
 *    also writes `added_to_project` on the task being assigned;
 * 4. the person's task-only access on the project card;
 * 5. (M2b) Inbox / push: "added you to {project}", "made you a {role}".
 */
export const onMemberWrite = onDocumentWritten(
  { document: 'projects/{projectId}/members/{personId}', retry: true },
  retried('onMemberWrite', async (event) => {
    const { projectId, personId } = event.params;
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const firestore = db();
    const projectRef = firestore.collection(COL.projects).doc(projectId);
    const memberRef = projectRef.collection(COL.members).doc(personId);
    const steps = new Steps({ projectId, personId, eventId: event.id });
    await steps.run('memberIds', () =>
      syncMemberIds(firestore, projectId, before && approves(before) ? personId : null),
    );

    // As they are now: a late event must not bring back or tell someone who has left since.
    const [project, member] = await firestore.getAll(projectRef, memberRef);
    if (projectGoing(project?.data())) {
      steps.finish();
      return;
    }
    const now = member?.data() ?? null;

    await steps.run('state', async () => {
      if (after?.state !== 'pending') return;
      const joined = await firestore.runTransaction(async (tx) => {
        const [current, pub] = await tx.getAll(
          memberRef,
          firestore.collection(COL.peoplePublic).doc(personId),
        );
        if (current?.get('state') !== 'pending' || pub?.get('state') !== 'active') return false;
        tx.update(memberRef, { state: 'active' });
        return true;
      });
      if (joined) logger.info('pending member already active', { projectId, personId });
    });

    await steps.run('history', async () => {
      const { drafts, actor } = diffMember(personId, before, after);
      await writeProjectAuditEvents(firestore, projectId, event.id, actor, drafts);
    });

    await steps.run('task history', async () => {
      if (before || after?.via !== 'assignment' || typeof after.viaTaskId !== 'string') return;
      const task = await projectRef.collection(COL.tasks).doc(after.viaTaskId).get();
      if (task.exists)
        await writeAuditEvents(
          firestore,
          projectId,
          after.viaTaskId,
          `${event.id}_task`,
          { actorId: typeof after.addedBy === 'string' ? after.addedBy : null, actorKind: 'user' },
          [
            {
              type: 'added_to_project',
              field: 'members',
              old: null,
              new: personId,
              meta: { personId, pending: after.state === 'pending' },
            },
          ],
        );
    });

    await steps.run('task access', async () => {
      if (!before || !after) await syncTaskAccess(firestore, projectId, [personId]);
    });
    // M4 (E75): rules naming a person who left or was removed pause.
    await steps.run('rules', async () => {
      if (!before || after || now) return;
      const names = await publicNames(firestore, [personId]);
      await pauseRulesFor(
        firestore,
        projectId,
        { people: [{ id: personId, name: names.get(personId) ?? null }] },
        event.id,
      );
    });

    await steps.run('notifications', async () => {
      if (!now) return;
      // A role that changed again since: the event of that change tells them.
      if (before && now.role !== after?.role) return;
      await notifyMemberWrite(firestore, {
        eventId: event.id,
        projectId,
        personId,
        before,
        after,
      });
    });
    steps.finish();
  }),
);

// ---------------------------------------------------------------- callables

function fail(code: MemberCallableErrorCode, message: string): never {
  throw new HttpsError('failed-precondition', message, { code });
}

function idArg(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v || v.length > 128 || v.includes('/'))
    throw new HttpsError('invalid-argument', `${name} is required`);
  return v;
}

function args(data: unknown): Record<string, unknown> {
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
}

function projectAudit(
  tx: Transaction,
  projectId: string,
  id: string,
  actorId: string,
  type: ProjectAuditEventType,
  field: string,
  oldValue: unknown,
  newValue: unknown,
  meta: Record<string, unknown>,
): void {
  const ref = db().collection(COL.projects).doc(projectId).collection(COL.audit).doc(id);
  tx.set(ref, {
    type,
    field,
    old: oldValue,
    new: newValue,
    meta,
    actorId,
    actorKind: 'user',
    at: FieldValue.serverTimestamp(),
  });
}

/** Anyone in the project except the owner leaves it, also with own tasks only (KD-103). Their tasks stay theirs. */
export const leaveProject = onCall(async (request) => {
  const pid = requirePid(request);
  const projectId = idArg(args(request.data).projectId, 'projectId');
  const firestore = db();
  const memberRef = firestore.doc(`${COL.projects}/${projectId}/${COL.members}/${pid}`);
  const at = Date.now();
  await firestore.runTransaction(async (tx) => {
    const m = await tx.get(memberRef);
    const out = await prepareTakeOut(tx, firestore, projectId, pid);
    if (!m.exists && !out.wasIn) fail('not_member', 'You are not in this project');
    if (m.get('role') === 'owner') fail('owner_cannot_leave', 'Transfer ownership first');
    if (m.exists) tx.delete(memberRef);
    out.write(pid);
    projectAudit(tx, projectId, `leave_${at}_${pid}`, pid, 'member_left', 'members', pid, null, {
      personId: pid,
      role: m.get('role') ?? null,
    });
  });
  const ownerId = (await firestore.collection(COL.projects).doc(projectId).get()).get(
    'ownerId',
  ) as unknown;
  if (typeof ownerId === 'string')
    await notifyProjectEvent(firestore, {
      eventKey: `leave_${projectId}_${pid}_${at}`,
      type: 'member_left',
      projectId,
      recipientId: ownerId,
      actorId: pid,
    });
  return { ok: true };
});

/**
 * The owner removes a member, a viewer or someone with own tasks only (KD-103); `unassign: true` also
 * unassigns them from every task. Without it they keep those tasks, outside the project.
 */
export const removeMember = onCall(async (request) => {
  const pid = requirePid(request);
  const a = args(request.data);
  const projectId = idArg(a.projectId, 'projectId');
  const personId = idArg(a.personId, 'personId');
  const unassign = a.unassign === true;
  const firestore = db();
  const members = firestore.collection(COL.projects).doc(projectId).collection(COL.members);
  const [me, target] = await Promise.all([members.doc(pid).get(), members.doc(personId).get()]);
  if (me.get('role') !== 'owner') fail('not_owner', 'Only the owner can remove people');
  if (!target.exists) {
    const person = await firestore.doc(paths.taskPerson(projectId, personId)).get();
    if (person.get('state') !== 'in' && !(await assignedHere(firestore, projectId, personId)))
      fail('not_member', 'This person is not in the project');
  }
  if (target.get('role') === 'owner') fail('not_owner', 'The owner cannot be removed');
  const unassignedCount = unassign
    ? await unassignEverywhere(firestore, projectId, personId, pid)
    : 0;
  const removed = await firestore.runTransaction(async (tx) => {
    const t = await tx.get(members.doc(personId));
    const out = await prepareTakeOut(tx, firestore, projectId, personId);
    // Out already, by another tap or an earlier removal that left them their tasks.
    if (!t.exists && !out.wasIn && !unassignedCount) return false;
    if (t.exists) tx.delete(t.ref);
    out.write(pid);
    projectAudit(
      tx,
      projectId,
      `remove_${Date.now()}_${personId}`,
      pid,
      'member_removed',
      'members',
      personId,
      null,
      { personId, role: t.get('role') ?? null, unassignedCount },
    );
    return t.exists || out.wasIn;
  });
  if (!removed) return { ok: true, unassignedCount };
  await notifyProjectEvent(firestore, {
    eventKey: `remove_${projectId}_${personId}_${Date.now()}`,
    type: 'removed_from_project',
    projectId,
    recipientId: personId,
    actorId: pid,
  });
  return { ok: true, unassignedCount };
});

/** The owner makes an active member the owner; the old owner becomes a Member. */
export const transferOwnership = onCall(async (request) => {
  const pid = requirePid(request);
  const a = args(request.data);
  const projectId = idArg(a.projectId, 'projectId');
  const toPersonId = idArg(a.toPersonId, 'toPersonId');
  if (toPersonId === pid) throw new HttpsError('invalid-argument', 'Choose another member');
  const firestore = db();
  const projectRef = firestore.collection(COL.projects).doc(projectId);
  await firestore.runTransaction(async (tx) => {
    const [project, me, target] = await Promise.all([
      tx.get(projectRef),
      tx.get(projectRef.collection(COL.members).doc(pid)),
      tx.get(projectRef.collection(COL.members).doc(toPersonId)),
    ]);
    if (!project.exists) throw new HttpsError('not-found', 'Project not found');
    if (project.get('personal') === true || projectId.startsWith('personal_'))
      fail('personal_project', 'The Personal project cannot change owner');
    if (project.get('ownerId') !== pid || me.get('role') !== 'owner')
      fail('not_owner', 'Only the owner can transfer ownership');
    if (!target.exists) fail('not_member', 'This person is not a member');
    if (target.get('state') !== 'active') fail('target_pending', 'They are not on Karyavali yet');
    // KD-94: "Same as my account" now means the new Owner's.
    const approver = await ownerApproverField(firestore, tx, toPersonId);
    const now = FieldValue.serverTimestamp();
    tx.update(projectRef, {
      ownerId: toPersonId,
      ...approver,
      lastModifiedBy: pid,
      updatedAt: now,
    });
    tx.update(me.ref, { role: 'member', lastModifiedBy: pid, updatedAt: now });
    tx.update(target.ref, { role: 'owner', lastModifiedBy: pid, updatedAt: now });
    projectAudit(
      tx,
      projectId,
      `owner_${Date.now()}_${toPersonId}`,
      pid,
      'owner_transferred',
      'ownerId',
      pid,
      toPersonId,
      {
        fromPersonId: pid,
        toPersonId,
      },
    );
  });
  await notifyProjectEvent(firestore, {
    eventKey: `owner_${projectId}_${toPersonId}_${Date.now()}`,
    type: 'owner_transferred',
    projectId,
    recipientId: toPersonId,
    actorId: pid,
  });
  return { ok: true };
});
