/**
 * KD-103: people with "Own tasks only". Whoever is assigned a task is in the project until the Owner
 * removes them or they leave, also without a task left.
 *
 * `projects/{p}/taskPeople/{personId}` is the truth and only Functions touch it. What others see of it
 * is `taskPeopleIds` on the project card, always written in the same transaction. These people have no
 * member document and are never in `memberIds`, so they can read their own tasks and nothing else.
 */
import {
  FieldValue,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Timestamp,
  type Transaction,
} from 'firebase-admin/firestore';
import {
  COL,
  personalProjectId,
  type ProjectAuditEventType,
  type TaskPerson,
} from '@karyavali/shared';
import { projectGoing } from '../account/going';
import { cardFields, sameCard } from './plan';

const PERSONAL_PREFIX = personalProjectId('');

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

const projectRefOf = (db: Firestore, projectId: string) =>
  db.collection(COL.projects).doc(projectId);
const cardRefOf = (db: Firestore, projectId: string) =>
  db.collection(COL.projectCards).doc(projectId);

/** The Personal project never has other people; a project being deleted takes no one in. */
export function takesTaskPeople(project: DocumentSnapshot | undefined): boolean {
  return (
    !!project?.exists &&
    !projectGoing(project.data()) &&
    project.get('personal') !== true &&
    !project.id.startsWith(PERSONAL_PREFIX)
  );
}

/** Who is in the project with own tasks only. Some may have become members since: the card leaves them out. */
export async function readTaskPeople(
  tx: Transaction,
  projectRef: DocumentReference,
): Promise<string[]> {
  const snap = await tx.get(projectRef.collection(COL.taskPeople).where('state', '==', 'in'));
  return snap.docs.map((d) => d.id);
}

/** The project card with these people, when that changes it. */
export function writeCard(
  tx: Transaction,
  project: DocumentSnapshot,
  card: DocumentSnapshot,
  people: readonly string[],
): void {
  if (!project.exists) return;
  const next = cardFields(
    project.data() as DocumentData,
    strings(card.get('taskAccessIds')),
    people,
  );
  if (card.exists && sameCard(card.data() as DocumentData, next)) return;
  tx.set(card.ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
}

type Entry = Omit<TaskPerson<unknown>, 'at' | 'personId'>;

const writePerson = (tx: Transaction, ref: DocumentReference, entry: Entry): unknown =>
  tx.set(ref, {
    personId: ref.id,
    ...entry,
    at: FieldValue.serverTimestamp(),
  } satisfies TaskPerson<unknown>);

function history(
  tx: Transaction,
  projectRef: DocumentReference,
  id: string,
  entry: {
    type: ProjectAuditEventType;
    personId: string;
    actorId: string | null;
    meta: Record<string, unknown>;
  },
): void {
  const { type, personId, actorId, meta } = entry;
  const added = type === 'task_person_added';
  tx.set(projectRef.collection(COL.audit).doc(id), {
    type,
    field: 'members',
    old: added ? null : personId,
    new: added ? personId : null,
    meta: { personId, ...meta },
    actorId,
    actorKind: actorId ? 'user' : 'system',
    at: FieldValue.serverTimestamp(),
  });
}

/**
 * These people were just assigned a task: take in who is not in the project yet. Returns who was added.
 *
 * Safe when the event comes twice or late: someone who is in stays as they are, and someone who was
 * removed comes back only by an assignment from after the removal. Both moments are commit times of
 * Firestore, so they compare.
 */
export async function addTaskPeople(
  db: Firestore,
  input: {
    eventId: string;
    projectId: string;
    taskId: string;
    personIds: readonly string[];
    /** When the assignment was written (`updateTime` of the task in the event). */
    assignedAt: Timestamp | undefined;
    by: string | null;
    /** The next task of a repeat: nobody assigned them again, so who was removed stays out. */
    repeated?: boolean;
  },
): Promise<string[]> {
  const { projectId, taskId, assignedAt } = input;
  if (input.personIds.length === 0 || projectId.startsWith(PERSONAL_PREFIX)) return [];
  const projectRef = projectRefOf(db, projectId);
  const cardRef = cardRefOf(db, projectId);
  const members = projectRef.collection(COL.members);
  const taskPeople = projectRef.collection(COL.taskPeople);

  // Most assignments are to people who are in already: no transaction for them. The member documents,
  // not `memberIds`, which follows them a moment later.
  const [project, card, ...memberDocs] = await db.getAll(
    projectRef,
    cardRef,
    ...input.personIds.map((id) => members.doc(id)),
  );
  if (!takesTaskPeople(project)) return [];
  const here = strings(card?.get('taskPeopleIds'));
  const ids = input.personIds.filter((id, i) => !here.includes(id) && !memberDocs[i]?.exists);
  if (ids.length === 0) return [];

  return db.runTransaction(async (tx) => {
    const [[now, cardNow, ...rest], people] = await Promise.all([
      tx.getAll(
        projectRef,
        cardRef,
        ...ids.flatMap((id) => [
          members.doc(id),
          db.collection(COL.people).doc(id),
          taskPeople.doc(id),
        ]),
      ),
      readTaskPeople(tx, projectRef),
    ]);
    if (!now || !cardNow || !takesTaskPeople(now)) return [];
    const added = ids.filter((_, i) => {
      const [member, person, was] = rest.slice(i * 3, i * 3 + 3);
      // No person: their account was deleted since.
      if (member?.exists || !person?.exists) return false;
      if (!was?.exists) return true;
      if (was.get('state') !== 'out' || input.repeated) return false;
      const removedAt = was.updateTime;
      return !!assignedAt && !!removedAt && assignedAt.valueOf() > removedAt.valueOf();
    });
    writeCard(tx, now, cardNow, [...people, ...added]);
    for (const personId of added) {
      writePerson(tx, taskPeople.doc(personId), {
        state: 'in',
        by: input.by,
        taskId,
        via: 'assignment',
      });
      history(tx, projectRef, `${input.eventId}_person_${personId}`, {
        type: 'task_person_added',
        personId,
        actorId: input.by,
        meta: { taskId },
      });
    }
    return added;
  });
}

/**
 * Part of the transaction that takes someone out of a project, as a member or with own tasks only:
 * reads now, and `write` afterwards marks them `out` and takes them off the card. Also for members, or
 * an assignment event that is still on its way would take them in again.
 */
export async function prepareTakeOut(
  tx: Transaction,
  db: Firestore,
  projectId: string,
  personId: string,
): Promise<{ wasIn: boolean; write(by: string): void }> {
  const projectRef = projectRefOf(db, projectId);
  const ref = projectRef.collection(COL.taskPeople).doc(personId);
  const [[project, card, person], people] = await Promise.all([
    tx.getAll(projectRef, cardRefOf(db, projectId), ref),
    readTaskPeople(tx, projectRef),
  ]);
  return {
    wasIn: person?.get('state') === 'in',
    write(by) {
      if (!project || !card || !takesTaskPeople(project)) return;
      const via = (person?.get('via') as TaskPerson['via'] | undefined) ?? 'assignment';
      writePerson(tx, ref, { state: 'out', by, taskId: null, via });
      writeCard(
        tx,
        project,
        card,
        people.filter((id) => id !== personId),
      );
    },
  };
}

/** Is this person assigned to a live task of the project? */
export async function assignedHere(
  db: Firestore,
  projectId: string,
  personId: string,
): Promise<boolean> {
  const snap = await projectRefOf(db, projectId)
    .collection(COL.tasks)
    .where('responsibleIds', 'array-contains', personId)
    .where('deletedAt', '==', null)
    .select('assigneeIds')
    .get();
  return snap.docs.some((d) => strings(d.get('assigneeIds')).includes(personId));
}

async function projectsOf(db: Firestore, personId: string): Promise<DocumentSnapshot[]> {
  const snap = await db.collectionGroup(COL.taskPeople).where('personId', '==', personId).get();
  return snap.docs;
}

/**
 * Account deletion: nothing of this person stays in `taskPeople` or on a card. Run before their own
 * record goes, and once more after: from then on `addTaskPeople` finds no person to add.
 */
export async function eraseTaskPerson(db: Firestore, personId: string): Promise<number> {
  const docs = await projectsOf(db, personId);
  for (const d of docs) {
    const projectRef = d.ref.parent.parent as DocumentReference;
    await db.runTransaction(async (tx) => {
      const [[project, card, person], people] = await Promise.all([
        tx.getAll(projectRef, cardRefOf(db, projectRef.id), d.ref),
        readTaskPeople(tx, projectRef),
      ]);
      if (!person?.exists) return;
      tx.delete(d.ref);
      if (!project || !card || !takesTaskPeople(project) || person.get('state') !== 'in') return;
      writeCard(
        tx,
        project,
        card,
        people.filter((id) => id !== personId),
      );
      // A full member has left already, under the same id.
      if (!strings(project.get('memberIds')).includes(personId))
        history(tx, projectRef, `account_left_${personId}`, {
          type: 'member_left',
          personId,
          actorId: personId,
          meta: { role: null },
        });
    });
  }
  return docs.length;
}

/**
 * A number changed (P8): in the projects the caller owns, the new number is in where the old one was.
 * The old one goes, unless tasks that others made are still assigned to it.
 */
export async function moveTaskPerson(
  db: Firestore,
  input: { callerId: string; fromPersonId: string; toPersonId: string },
): Promise<number> {
  const { callerId, fromPersonId, toPersonId } = input;
  let moved = 0;
  for (const d of await projectsOf(db, fromPersonId)) {
    if (d.get('state') !== 'in') continue;
    const projectRef = d.ref.parent.parent as DocumentReference;
    const stays = await assignedHere(db, projectRef.id, fromPersonId);
    const done = await db.runTransaction(async (tx) => {
      const toRef = projectRef.collection(COL.taskPeople).doc(toPersonId);
      const [[project, card, from, to, member], people] = await Promise.all([
        tx.getAll(
          projectRef,
          cardRefOf(db, projectRef.id),
          d.ref,
          toRef,
          projectRef.collection(COL.members).doc(toPersonId),
        ),
        readTaskPeople(tx, projectRef),
      ]);
      if (!project || !card || !takesTaskPeople(project)) return false;
      if (project.get('ownerId') !== callerId || from?.get('state') !== 'in') return false;
      const next = new Set(people);
      const key = `reassign_${Date.now()}`;
      if (!member?.exists && to?.get('state') !== 'in') {
        next.add(toPersonId);
        writePerson(tx, toRef, { state: 'in', by: callerId, taskId: null, via: 'number_change' });
        history(tx, projectRef, `${key}_${toPersonId}`, {
          type: 'task_person_added',
          personId: toPersonId,
          actorId: callerId,
          meta: { taskId: null },
        });
      }
      if (!stays) {
        next.delete(fromPersonId);
        writePerson(tx, d.ref, {
          state: 'out',
          by: callerId,
          taskId: null,
          via: 'number_change',
        });
        history(tx, projectRef, `${key}_${fromPersonId}`, {
          type: 'member_removed',
          personId: fromPersonId,
          actorId: callerId,
          meta: { role: null, unassignedCount: 0, reason: 'number_changed', toPersonId },
        });
      }
      writeCard(tx, project, card, [...next]);
      return true;
    });
    if (done) moved++;
  }
  return moved;
}
