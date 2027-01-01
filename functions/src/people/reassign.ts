/**
 * reassignPerson (L7, F9, P8): a contact's number changed. See
 * packages/shared/src/numberChange.ts for the contract.
 */
import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import {
  COL,
  computeResponsibleIds,
  replaceAssignee,
  replaceGroupPerson,
  type PhoneKeyIndex,
  type ReassignPersonResult,
  type ReassignScope,
} from '@karyavali/shared';
import { replaceTaskApprover } from '../approval/service';
import { moveTaskPerson, prepareTakeOut } from '../collab/task-people';
import { ensureDormant } from './service';
import { toPublicFields } from './projection';

const BATCH = 400;

export class ReassignError extends Error {
  constructor(
    readonly code: 'same_person' | 'same_number' | 'not_found',
    message: string,
  ) {
    super(message);
  }
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** The fields a task gets when `from` is replaced by `to` (assignees, responsible, part done). */
export function reassignTaskUpdate(
  task: DocumentData,
  fromPersonId: string,
  toPersonId: string,
  actorId: string,
): Record<string, unknown> | null {
  const assignees = strings(task.assigneeIds);
  if (!assignees.includes(fromPersonId)) return null;
  const next = replaceAssignee(assignees, fromPersonId, toPersonId);
  const creator = typeof task.creatorId === 'string' ? task.creatorId : null;
  const update: Record<string, unknown> = {
    assigneeIds: next,
    responsibleIds: computeResponsibleIds(next, creator),
    lastModifiedBy: actorId,
    updatedAt: FieldValue.serverTimestamp(),
    serverNote: {
      code: 'number_changed',
      at: FieldValue.serverTimestamp(),
      fromPersonId,
      toPersonId,
    },
    // M4: P8 number moves never start rules (A91).
    serverWrite: {
      kind: 'bulk',
      id: `number_changed_${fromPersonId}_${toPersonId}_${Date.now()}`,
      reason: 'number_changed',
    },
  };
  const completion = task.completion as
    { doneBy?: Record<string, unknown>; photos?: Record<string, unknown> } | undefined;
  const doneBy = completion?.doneBy ?? {};
  if (fromPersonId in doneBy) {
    update[`completion.doneBy.${fromPersonId}`] = FieldValue.delete();
    if (!(toPersonId in doneBy)) update[`completion.doneBy.${toPersonId}`] = doneBy[fromPersonId];
  }
  const photos = completion?.photos ?? {};
  if (fromPersonId in photos) {
    update[`completion.photos.${fromPersonId}`] = FieldValue.delete();
    if (!(toPersonId in photos)) update[`completion.photos.${toPersonId}`] = photos[fromPersonId];
  }
  return update;
}

export async function reassignPerson(
  db: Firestore,
  input: {
    callerId: string;
    fromPersonId: string;
    toPhoneE164: string;
    toPhoneKey: string;
    scope: ReassignScope;
  },
): Promise<ReassignPersonResult> {
  const { callerId, fromPersonId } = input;
  const fromRef = db.collection(COL.people).doc(fromPersonId);
  const from = await fromRef.get();
  if (!from.exists) throw new ReassignError('not_found', 'Person not found');
  if (from.get('phoneKey') === input.toPhoneKey)
    throw new ReassignError('same_number', 'That is already their number');

  // Old number dormant, created by the caller, new number unknown: re-key the record itself.
  if (from.get('state') === 'dormant' && from.get('createdBy') === callerId) {
    const rekeyed = await db.runTransaction(async (tx) => {
      const newKeyRef = db.collection(COL.phoneKeys).doc(input.toPhoneKey);
      const [taken, person] = await Promise.all([tx.get(newKeyRef), tx.get(fromRef)]);
      if (taken.exists || person.get('state') !== 'dormant') return false;
      const oldKey = person.get('phoneKey') as unknown;
      if (typeof oldKey === 'string' && oldKey) tx.delete(db.collection(COL.phoneKeys).doc(oldKey));
      tx.set(newKeyRef, { personId: fromPersonId } satisfies PhoneKeyIndex);
      tx.update(fromRef, { phoneE164: input.toPhoneE164, phoneKey: input.toPhoneKey });
      tx.set(db.collection(COL.peoplePublic).doc(fromPersonId), {
        ...toPublicFields({
          state: 'dormant',
          displayName: (person.get('displayName') as string | null) ?? null,
          avatarUrl: (person.get('avatarUrl') as string | null) ?? null,
          phoneE164: input.toPhoneE164,
        }),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });
    if (rekeyed)
      return {
        mode: 'updated_dormant',
        toPersonId: fromPersonId,
        toActive: false,
        movedOpen: 0,
        movedDone: 0,
        movedMemberships: 0,
        movedGroups: 0,
      };
  }

  const to = await ensureDormant(db, {
    phoneE164: input.toPhoneE164,
    phoneKey: input.toPhoneKey,
    createdBy: callerId,
  });
  if (to.personId === fromPersonId) throw new ReassignError('same_person', 'Same person');
  const base = {
    toPersonId: to.personId,
    toActive: to.state === 'active',
    movedOpen: 0,
    movedDone: 0,
    movedMemberships: 0,
    movedGroups: 0,
  };
  if (input.scope === 'keep_history') return { mode: 'kept', ...base };

  // Tasks the caller created that are assigned to the old person (live ones, any status).
  const tasks = await db
    .collectionGroup(COL.tasks)
    .where('assigneeIds', 'array-contains', fromPersonId)
    .where('deletedAt', '==', null)
    .get();
  const mine = tasks.docs.filter((d) => d.get('creatorId') === callerId);
  for (let i = 0; i < mine.length; i += BATCH) {
    const batch = db.batch();
    for (const d of mine.slice(i, i + BATCH)) {
      const update = reassignTaskUpdate(d.data(), fromPersonId, to.personId, callerId);
      if (!update) continue;
      batch.update(d.ref, update);
      if (d.get('statusCategory') === 'done') base.movedDone++;
      else base.movedOpen++;
    }
    await batch.commit();
  }

  // Memberships the caller added, in projects the caller owns.
  const projects = await db
    .collection(COL.projects)
    .where('memberIds', 'array-contains', fromPersonId)
    .get();
  for (const p of projects.docs) {
    if (p.get('ownerId') !== callerId) continue;
    const members = p.ref.collection(COL.members);
    const moved = await db.runTransaction(async (tx) => {
      const [old, existing, project] = await Promise.all([
        tx.get(members.doc(fromPersonId)),
        tx.get(members.doc(to.personId)),
        tx.get(p.ref),
      ]);
      const own = project.get('approver') === fromPersonId;
      const fromAccount = project.get('ownerApprover') === fromPersonId;
      const withoutOld = (ids: unknown) => strings(ids).filter((id) => id !== fromPersonId);
      if (!old.exists || old.get('addedBy') !== callerId || old.get('role') === 'owner')
        return false;
      const out = await prepareTakeOut(tx, db, p.id, fromPersonId);
      if (!existing.exists)
        tx.set(members.doc(to.personId), {
          role: old.get('role') as unknown,
          state: to.state === 'active' ? 'active' : 'pending',
          addedBy: callerId,
          addedAt: FieldValue.serverTimestamp(),
          via: old.get('via') as unknown,
          viaTaskId: null,
        });
      tx.delete(old.ref);
      out.write(callerId);
      // KD-94: the new number approves what the old one did.
      if (own || fromAccount)
        tx.update(p.ref, {
          ...(own ? { approver: to.personId } : {}),
          ...(fromAccount ? { ownerApprover: to.personId } : {}),
          // At once: the approver changes once, not again when the lists follow the members.
          memberIds: [...new Set([...withoutOld(project.get('memberIds')), to.personId])].sort(),
          cannotApprove: [
            ...new Set([
              ...withoutOld(project.get('cannotApprove')),
              ...(existing.exists || to.state === 'active' ? [] : [to.personId]),
            ]),
          ].sort(),
          lastModifiedBy: callerId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      tx.set(p.ref.collection(COL.audit).doc(`reassign_${Date.now()}_${fromPersonId}`), {
        type: 'member_removed',
        field: 'members',
        old: fromPersonId,
        new: null,
        meta: {
          personId: fromPersonId,
          role: (old.get('role') as unknown) ?? null,
          unassignedCount: 0,
          reason: 'number_changed',
          toPersonId: to.personId,
        },
        actorId: callerId,
        actorKind: 'user',
        at: FieldValue.serverTimestamp(),
      });
      return true;
    });
    if (moved) {
      await replaceTaskApprover(db, p.id, fromPersonId, to.personId);
      base.movedMemberships++;
    }
  }

  // KD-103: projects of the caller where the old number has own tasks only.
  await moveTaskPerson(db, { callerId, fromPersonId, toPersonId: to.personId });

  // KD-94: the caller's account names the new number. After the projects above, where the approver
  // so changes together with the members.
  const prefsRef = db.collection(COL.people).doc(callerId).collection(COL.prefs).doc('main');
  await db.runTransaction(async (tx) => {
    if ((await tx.get(prefsRef)).get('approver') === fromPersonId)
      tx.update(prefsRef, { approver: to.personId, updatedAt: FieldValue.serverTimestamp() });
  });

  // M3 (E56): the caller's groups now hold the new person.
  const groups = await db
    .collection(COL.people)
    .doc(callerId)
    .collection(COL.groups)
    .where('memberPersonIds', 'array-contains', fromPersonId)
    .get();
  for (const g of groups.docs) {
    const next = replaceGroupPerson(strings(g.get('memberPersonIds')), fromPersonId, to.personId);
    if (next) {
      await g.ref.update({ memberPersonIds: next, updatedAt: FieldValue.serverTimestamp() });
      base.movedGroups = (base.movedGroups ?? 0) + 1;
    }
  }
  return { mode: 'moved', ...base };
}
