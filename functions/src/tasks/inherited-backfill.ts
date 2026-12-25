/**
 * KD-77 one-time backfill of `inheritedIds` on subtasks: the people assigned to any task above.
 * onTaskWrite keeps the field right from now on, but only for tasks that are written; this fills
 * the ones that exist already. Run it with functions/scripts/inherited-backfill.mjs after the
 * rules, indexes and functions are deployed.
 *
 * Safe to repeat: only tasks whose list differs are written, each in a transaction that works
 * the list out again from the parent as it is then. Parents are done before their subtasks.
 * Archived and deleted subtasks are included, because they can come back. Linked tasks and the
 * tombstones of moved tasks are left alone. No History, notification or updatedAt change.
 */
import type { DocumentReference, Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { COL, inheritedIdsOf } from '@karyavali/shared';
import { valuesEqual } from '../lib/equality';

export interface InheritedBackfillCounts {
  projects: number;
  tasks: number;
  subtasks: number;
  /** Subtasks with someone assigned above them. */
  withPeople: number;
  /** Subtasks whose stored list differs. */
  todo: number;
  /** Written this run (0 in a dry run). */
  written: number;
  /** Right by the time of the write, so left alone. */
  skipped: number;
}

const PARALLEL = 20;

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

type Doc = Pick<QueryDocumentSnapshot, 'id' | 'ref' | 'get'>;

/** The subtasks of one project, parents first, with the list each should have. */
export function planInherited(
  docs: readonly Doc[],
): { ref: DocumentReference; want: string[]; right: boolean }[] {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const people = new Map<string, string[]>();
  const depth = new Map<string, number>();
  /** Everyone assigned to this task or above it. `seen` stops at a loop in broken data. */
  const upTo = (id: string, seen: ReadonlySet<string>): string[] => {
    const known = people.get(id);
    if (known) return known;
    const d = byId.get(id);
    if (!d || seen.has(id)) return [];
    const parentId = d.get('parentId') as unknown;
    const above = typeof parentId === 'string' ? upTo(parentId, new Set([...seen, id])) : [];
    const all = inheritedIdsOf({ assigneeIds: strings(d.get('assigneeIds')), inheritedIds: above });
    people.set(id, all);
    depth.set(id, typeof parentId === 'string' ? (depth.get(parentId) ?? 0) + 1 : 0);
    return all;
  };
  return docs
    .filter(
      (d) =>
        typeof d.get('parentId') === 'string' &&
        d.get('kind') !== 'mirror' &&
        d.get('movedTo') == null,
    )
    .map((d) => {
      upTo(d.id, new Set());
      const want = upTo(d.get('parentId') as string, new Set());
      const right = valuesEqual(d.get('inheritedIds') ?? [], want);
      return { ref: d.ref, want, right, level: depth.get(d.id) ?? 0 };
    })
    .sort((a, b) => a.level - b.level)
    .map(({ ref, want, right }) => ({ ref, want, right }));
}

/** Go through every project; with `write`, store the lists that differ. */
export async function backfillInherited(
  db: Firestore,
  opts: { write: boolean; log?: (line: string) => void },
): Promise<InheritedBackfillCounts> {
  const counts: InheritedBackfillCounts = {
    projects: 0,
    tasks: 0,
    subtasks: 0,
    withPeople: 0,
    todo: 0,
    written: 0,
    skipped: 0,
  };
  for (const project of await db.collection(COL.projects).listDocuments()) {
    counts.projects++;
    const tasks = project.collection(COL.tasks);
    const snap = await tasks
      .select('parentId', 'assigneeIds', 'inheritedIds', 'kind', 'movedTo')
      .get();
    const plan = planInherited(snap.docs);
    counts.tasks += snap.size;
    counts.subtasks += plan.length;
    counts.withPeople += plan.filter((p) => p.want.length > 0).length;
    const todo = plan.filter((p) => !p.right);
    counts.todo += todo.length;
    for (const p of todo) opts.log?.(`${p.ref.path} -> ${p.want.length} people`);
    if (!opts.write) continue;
    const fix = (ref: DocumentReference) =>
      db.runTransaction(async (tx) => {
        const task = await tx.get(ref);
        const parentId = task.get('parentId') as unknown;
        if (!task.exists || typeof parentId !== 'string' || task.get('movedTo') != null)
          return false;
        const parent = await tx.get(tasks.doc(parentId));
        const want = parent.exists
          ? inheritedIdsOf({
              assigneeIds: strings(parent.get('assigneeIds')),
              inheritedIds: strings(parent.get('inheritedIds')),
            })
          : [];
        if (valuesEqual(task.get('inheritedIds') ?? [], want)) return false;
        tx.update(ref, { inheritedIds: want });
        return true;
      });
    // A subtask written before its parent is put right by onTaskWrite, or by the next run.
    for (let i = 0; i < todo.length; i += PARALLEL)
      for (const wrote of await Promise.all(todo.slice(i, i + PARALLEL).map((p) => fix(p.ref))))
        if (wrote) counts.written++;
        else counts.skipped++;
  }
  return counts;
}
