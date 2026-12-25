/**
 * KD-85 one-time clean-up of relations that exist already with a deleted task (they are switched
 * off, and come back with a restore) or with a task that is not there any more (they go). From now
 * on onTaskWrite and onRelationWrite do this. Run it with functions/scripts/deleted-relations.mjs,
 * after those two are deployed: the older onRelationWrite would take the change for a removal by a
 * person, on both tasks.
 *
 * Safe to repeat: only relations that are wrong are written, each in a transaction that looks at
 * both tasks again. Moved tasks are left alone. No History or notification.
 */
import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { COL, relationDocId, type TaskSource } from '@karyavali/shared';
import { dropOrphan, planPair, settleRelation, sideOf } from './deleted-relations';

export interface DeletedRelationsCounts {
  tasks: number;
  /** Relation docs; most relations have two. */
  relations: number;
  /** Pairs to switch off (or on again). */
  todo: number;
  /** Relations to a task that is not there. */
  orphans: number;
  written: number;
  /** Right by the time of the write, so left alone. */
  skipped: number;
}

const PARALLEL = 20;

type Pair = [TaskSource, TaskSource];
const keyOf = (t: TaskSource) => `${t.projectId}/${t.taskId}`;

/** `tasks` by "project/task"; `links` by "project/task/relationId". */
export function planDeletedRelations(
  tasks: ReadonlyMap<string, DocumentData>,
  links: ReadonlyMap<string, DocumentData>,
): { settle: Pair[]; orphans: Pair[] } {
  const settle: Pair[] = [];
  const orphans: Pair[] = [];
  const seen = new Set<string>();
  for (const [path, link] of links) {
    const [projectId, taskId] = path.split('/') as [string, string];
    const a = { projectId, taskId };
    const b = { projectId: String(link.otherProjectId), taskId: String(link.otherTaskId) };
    const [ta, tb] = [tasks.get(keyOf(a)), tasks.get(keyOf(b))];
    if (!ta || ta.movedTo != null) continue;
    if (!tb) {
      orphans.push([b, a]);
      continue;
    }
    const pair = [keyOf(a), keyOf(b)].sort().join(' ');
    if (tb.movedTo != null || seen.has(pair)) continue;
    seen.add(pair);
    const back = links.get(`${keyOf(b)}/${relationDocId(projectId, taskId)}`);
    if (!back) continue;
    const is = [sideOf(ta, link), sideOf(tb, back)] as const;
    const want = planPair(...is);
    if (want.some((w, i) => w.live !== is[i as 0 | 1].live || w.hides !== is[i as 0 | 1].hides))
      settle.push([a, b]);
  }
  return { settle, orphans };
}

export async function cleanDeletedRelations(
  db: Firestore,
  opts: { write: boolean; log?: (line: string) => void },
): Promise<DeletedRelationsCounts> {
  const [tasks, links] = await Promise.all([
    db.collectionGroup(COL.tasks).select('deletedAt', 'movedTo').get(),
    db
      .collectionGroup(COL.links)
      .select('otherProjectId', 'otherTaskId', 'deletedAt', 'otherSideHidden')
      .get(),
  ]);
  // projects/{p}/tasks/{t}[/links/{l}]
  const short = (path: string) =>
    path
      .split('/')
      .filter((_, i) => i % 2 === 1)
      .join('/');
  const under = (path: string, parts: number) =>
    path.startsWith(`${COL.projects}/`) && path.split('/').length === parts;
  const { settle, orphans } = planDeletedRelations(
    new Map(
      tasks.docs.filter((d) => under(d.ref.path, 4)).map((d) => [short(d.ref.path), d.data()]),
    ),
    new Map(
      links.docs.filter((d) => under(d.ref.path, 6)).map((d) => [short(d.ref.path), d.data()]),
    ),
  );
  const counts: DeletedRelationsCounts = {
    tasks: tasks.size,
    relations: links.size,
    todo: settle.length,
    orphans: orphans.length,
    written: 0,
    skipped: 0,
  };
  for (const [a, b] of settle) opts.log?.(`${keyOf(a)} <-> ${keyOf(b)}`);
  for (const [gone, other] of orphans) opts.log?.(`${keyOf(other)} -> ${keyOf(gone)} (not there)`);
  if (!opts.write) return counts;
  const work = [
    ...settle.map(
      ([a, b]) =>
        () =>
          settleRelation(db, a, b),
    ),
    ...orphans.map(
      ([gone, other]) =>
        () =>
          dropOrphan(db, gone, other),
    ),
  ];
  for (let i = 0; i < work.length; i += PARALLEL)
    for (const wrote of await Promise.all(work.slice(i, i + PARALLEL).map((w) => w())))
      if (wrote) counts.written++;
      else counts.skipped++;
  return counts;
}
