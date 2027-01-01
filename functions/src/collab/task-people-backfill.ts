/**
 * KD-103, once: everyone who has a task in a project on the day this goes live is in that project with
 * "Own tasks only". Run it with functions/scripts/task-people-backfill.mjs after the index and the
 * functions are deployed and before the app that lists projects by it.
 *
 * Finished and archived tasks count, deleted ones don't; Linked tasks and what is left of moved tasks
 * are not tasks here. Members are left alone, and so is everyone who has a `taskPeople` document: in
 * already, or removed since. No History and no notification.
 *
 * Safe to repeat. What it adds is marked `via: 'backfill'`, which is the list the undo goes by.
 */
import {
  FieldValue,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
import { COL } from '@karyavali/shared';
import { readTaskPeople, takesTaskPeople, writeCard } from './task-people';

export interface TaskPeopleBackfillCounts {
  projects: number;
  /** Projects with someone to add (or, in the undo, to take out). */
  withPeople: number;
  todo: number;
  written: number;
  /** Became a member, was removed or deleted their account meanwhile. */
  skipped: number;
}

interface Options {
  write: boolean;
  log?: (line: string) => void;
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const none = (): TaskPeopleBackfillCounts => ({
  projects: 0,
  withPeople: 0,
  todo: 0,
  written: 0,
  skipped: 0,
});

type Doc = Pick<DocumentSnapshot, 'id' | 'get'>;

/** Everyone with a live task among these, with one of their tasks. */
export function peopleWithTasks(tasks: readonly Doc[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const t of tasks) {
    if (t.get('deletedAt') != null || t.get('movedTo') != null || t.get('kind') === 'mirror')
      continue;
    for (const id of strings(t.get('assigneeIds'))) if (id && !found.has(id)) found.set(id, t.id);
  }
  return found;
}

/** Who of `found` may be added now: a known person, not a member, never in or out before. */
async function toAdd(
  get: (refs: DocumentReference[]) => Promise<DocumentSnapshot[]>,
  db: Firestore,
  project: DocumentReference,
  found: ReadonlyMap<string, string>,
): Promise<string[]> {
  const ids = [...found.keys()];
  if (ids.length === 0) return [];
  const docs = await get(
    ids.flatMap((id) => [
      project.collection(COL.members).doc(id),
      db.collection(COL.people).doc(id),
      project.collection(COL.taskPeople).doc(id),
    ]),
  );
  return ids.filter(
    (_, i) => !docs[i * 3]?.exists && docs[i * 3 + 1]?.exists && !docs[i * 3 + 2]?.exists,
  );
}

const cardOf = (db: Firestore, project: DocumentReference) =>
  db.collection(COL.projectCards).doc(project.id);

export async function backfillTaskPeople(
  db: Firestore,
  opts: Options,
): Promise<TaskPeopleBackfillCounts> {
  const counts = none();
  for (const { ref } of (await db.collection(COL.projects).select().get()).docs) {
    const project = await ref.get();
    if (!takesTaskPeople(project)) continue;
    counts.projects++;
    const tasks = await ref
      .collection(COL.tasks)
      .where('deletedAt', '==', null)
      .select('assigneeIds', 'deletedAt', 'movedTo', 'kind')
      .get();
    const found = peopleWithTasks(tasks.docs);
    const ids = await toAdd((refs) => db.getAll(...refs), db, ref, found);
    if (ids.length === 0) continue;
    counts.withPeople++;
    counts.todo += ids.length;
    for (const id of ids) opts.log?.(`${ref.id} + ${id}`);
    if (!opts.write) continue;
    const added = await db.runTransaction(async (tx) => {
      const [[now, card], people] = await Promise.all([
        tx.getAll(ref, cardOf(db, ref)),
        readTaskPeople(tx, ref),
      ]);
      if (!now || !card || !takesTaskPeople(now)) return 0;
      const still = await toAdd(
        (refs) => tx.getAll(...refs),
        db,
        ref,
        new Map(ids.map((id) => [id, found.get(id) as string])),
      );
      for (const personId of still)
        tx.set(ref.collection(COL.taskPeople).doc(personId), {
          personId,
          state: 'in',
          at: FieldValue.serverTimestamp(),
          by: null,
          taskId: found.get(personId) ?? null,
          via: 'backfill',
        });
      writeCard(tx, now, card, [...people, ...still]);
      return still.length;
    });
    counts.written += added;
    counts.skipped += ids.length - added;
  }
  return counts;
}

/** Takes out again whom the backfill added and who is still in. They keep their tasks. */
export async function undoTaskPeople(
  db: Firestore,
  opts: Options,
): Promise<TaskPeopleBackfillCounts> {
  const counts = none();
  for (const { ref } of (await db.collection(COL.projects).select().get()).docs) {
    counts.projects++;
    const marked = ref.collection(COL.taskPeople).where('via', '==', 'backfill');
    const ids = (await marked.get()).docs.filter((d) => d.get('state') === 'in').map((d) => d.id);
    if (ids.length === 0) continue;
    counts.withPeople++;
    counts.todo += ids.length;
    for (const id of ids) opts.log?.(`${ref.id} - ${id}`);
    if (!opts.write) continue;
    const removed = await db.runTransaction(async (tx) => {
      const [[project, card], people, now] = await Promise.all([
        tx.getAll(ref, cardOf(db, ref)),
        readTaskPeople(tx, ref),
        tx.get(marked),
      ]);
      const out = now.docs.filter((d) => d.get('state') === 'in');
      for (const d of out) tx.delete(d.ref);
      const gone = new Set(out.map((d) => d.id));
      if (project && card)
        writeCard(
          tx,
          project,
          card,
          people.filter((id) => !gone.has(id)),
        );
      return out.length;
    });
    counts.written += removed;
    counts.skipped += Math.max(0, ids.length - removed);
  }
  return counts;
}
