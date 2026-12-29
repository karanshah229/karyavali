/**
 * KD-94, "Approver" for everything you own. The setting is private (people/{pid}/prefs/main); each
 * project the person owns has a copy in `ownerApprover`, where the rules and its members read it.
 *
 * The copy is written with the setting read in the same transaction, so it ends up right whichever
 * of two events runs last. Without an approver the field is removed, never null: the rules take a
 * missing one as "No approver".
 */
import {
  FieldValue,
  type DocumentData,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import {
  accountApproverOf,
  approverOf,
  canApproveIn,
  COL,
  decidingApprover,
  paths,
  type InboxMeta,
} from '@karyavali/shared';
import { projectGoing } from '../account/going';
import { valuesEqual } from '../lib/equality';
import { deliver, throwIfUndelivered } from '../notify/service';
import { approvalOf, taskForApprover, waitsForApproval } from './plan';

type Doc = Record<string, unknown>;

/** Read before writing: `ownerApprover` for a project of this person. */
export async function ownerApproverField(
  db: Firestore,
  tx: Transaction,
  ownerId: string,
): Promise<{ ownerApprover: string | FieldValue }> {
  const prefs = await tx.get(db.doc(paths.prefs(ownerId)));
  return { ownerApprover: accountApproverOf(prefs.data()) ?? FieldValue.delete() };
}

/**
 * Bring one project's copy in step with its Owner's account. `byOwner`: they changed it themselves,
 * so what follows is signed by them (History, finished tasks) and not told to them.
 */
export async function syncOwnerApprover(
  db: Firestore,
  projectId: string,
  byOwner: boolean,
): Promise<boolean> {
  const ref = db.doc(paths.project(projectId));
  return db.runTransaction(async (tx) => {
    const project = (await tx.get(ref)).data();
    const ownerId = project?.ownerId as unknown;
    if (!project || projectGoing(project) || typeof ownerId !== 'string' || !ownerId) return false;
    const { ownerApprover } = await ownerApproverField(db, tx, ownerId);
    const named = typeof ownerApprover === 'string' ? ownerApprover : null;
    if ((project.ownerApprover ?? null) === named) return false;
    // No updatedAt: the list of projects is ordered by it.
    tx.update(ref, {
      ownerApprover,
      lastModifiedBy: byOwner ? ownerId : FieldValue.delete(),
    });
    return true;
  });
}

/**
 * Projects written together. Every phone and browser of the Owner reads its whole list of projects
 * again after each write, and of their cards: 658 projects written one by one kept a phone busy for
 * 100 seconds.
 */
const AT_ONCE = 100;

/** `syncOwnerApprover` for many projects of one person and their cards, in one write. */
async function syncOwnedProjects(
  db: Firestore,
  ownerId: string,
  projects: readonly DocumentSnapshot[],
  byOwner: boolean,
): Promise<void> {
  await db.runTransaction(async (tx) => {
    const { ownerApprover } = await ownerApproverField(db, tx, ownerId);
    const named = typeof ownerApprover === 'string' ? ownerApprover : null;
    const [current, cards] = await Promise.all([
      tx.getAll(...projects.map((p) => p.ref)),
      tx.getAll(...projects.map((p) => db.doc(paths.projectCard(p.id)))),
    ]);
    current.forEach((snap, i) => {
      const project = snap.data();
      // Handed over since: the transfer took the new Owner's setting.
      if (!project || projectGoing(project) || project.ownerId !== ownerId) return;
      if ((project.ownerApprover ?? null) === named) return;
      tx.update(snap.ref, {
        ownerApprover,
        lastModifiedBy: byOwner ? ownerId : FieldValue.delete(),
      });
      // The Owner reads the cards as well; `refreshProjectCard` then finds them up to date.
      const card = cards[i];
      if (card?.exists)
        tx.update(card.ref, { ownerApprover: named, updatedAt: FieldValue.serverTimestamp() });
    });
  });
}

/** Did the person change it in the app? The server's own changes leave `updatedAt` as it is. */
const byThePerson = (before: Doc | null, after: Doc | null): boolean =>
  !valuesEqual(before?.updatedAt ?? null, after?.updatedAt ?? null);

/**
 * The account setting changed: copy it to every project the person owns, and tell whoever approves
 * now, once for all of them. Projects where tasks wait already get a row of their own, with those
 * tasks (`settleApprover`), so they are not in this one.
 */
export async function onAccountApprover(
  db: Firestore,
  input: { eventId: string; personId: string; before: Doc | null; after: Doc | null },
): Promise<void> {
  const { eventId, personId, before, after } = input;
  const named = accountApproverOf(after);
  if (accountApproverOf(before) === named) return;
  const byOwner = byThePerson(before, after);
  const owned = await db.collection(COL.projects).where('ownerId', '==', personId).get();
  for (let i = 0; i < owned.docs.length; i += AT_ONCE)
    await syncOwnedProjects(db, personId, owned.docs.slice(i, i + AT_ONCE), byOwner);

  if (!named || (byOwner && named === personId)) return;
  // Changed again since: that change's own event tells.
  if (accountApproverOf((await db.doc(paths.prefs(personId)).get()).data()) !== named) return;
  const quiet = (
    await inGroups(owned.docs, async (p) => {
      const project = p.data();
      const approval = { ...approvalOf(project), ownerApprover: named };
      if (project.archived === true || project.personal === true || projectGoing(project))
        return [];
      if (approverOf(null, approval)?.level !== 'account' || !canApproveIn(approval, named))
        return [];
      return (await tasksWaitFor(p, approval, named)) ? [] : [p];
    })
  ).flat();
  const first = quiet[0];
  if (!first) return;
  const name = first.get('name') as unknown;
  const meta: InboxMeta = {
    projectName: typeof name === 'string' ? name : null,
    ...(quiet.length > 1 ? { projectCount: quiet.length } : {}),
  };
  throwIfUndelivered(
    await deliver(
      db,
      [
        {
          type: 'approver_changed',
          actorId: null,
          projectId: first.id,
          taskId: null,
          recipientId: named,
          meta,
        },
      ],
      { eventKey: `${eventId}_account_approver` },
    ),
  );
}

/** Someone may own hundreds of projects: a few at a time. */
async function inGroups<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += 20)
    out.push(...(await Promise.all(items.slice(i, i + 20).map(work))));
  return out;
}

async function tasksWaitFor(
  project: DocumentSnapshot,
  approval: ReturnType<typeof approvalOf>,
  personId: string,
): Promise<boolean> {
  const open = await project.ref
    .collection(COL.tasks)
    .where('statusCategory', 'in', ['open', 'in_progress'])
    .get();
  return open.docs.some((d) => {
    const task: DocumentData = d.data();
    return (
      task.deletedAt == null &&
      task.archived !== true &&
      waitsForApproval(task, approval) &&
      decidingApprover(taskForApprover(task), approval) === personId
    );
  });
}

/**
 * Someone deletes their account: on every account that names them, its person takes their place, as
 * in the projects. Not signed (no `updatedAt`), so that person is told.
 */
export async function replaceDeletedApprover(db: Firestore, pid: string): Promise<number> {
  const named = await db.collectionGroup(COL.prefs).where('approver', '==', pid).get();
  let n = 0;
  for (const d of named.docs) {
    const owner = d.ref.parent.parent?.id;
    if (!owner || owner === pid) continue;
    await db.runTransaction(async (tx) => {
      if ((await tx.get(d.ref)).get('approver') === pid) tx.update(d.ref, { approver: owner });
    });
    n++;
  }
  return n;
}
