import {
  countSubtasksOf,
  droppedFieldNames,
  mapColumnByCategory,
  mapTagsByName,
  sortColumns,
  type BulkPlan,
} from '@karyavali/shared';

import type { ProjectDoc, TaskDoc } from '@/data/types';
import { LS } from '@/features/board/m3-strings';
import { fmt, formatNumber, plural } from '@/i18n';

import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';

/** "Move 6 tasks to Garden?" and what changes for them (KD-62), as T19 does for one task. */
export function bulkMoveLines(input: {
  plan: BulkPlan<BulkTask>;
  source: ProjectDoc;
  target: ProjectDoc;
  /** Every task this phone has of the source project. */
  tasks: readonly TaskDoc[];
  nameOf(id: string): string;
}): { title: string; lines: string[] } {
  const M = BKS.moveJob;
  const { plan, source, target } = input;
  const tasks = plan.change.map((i) => i.task);
  const n = tasks.length;
  const project = target.name;
  const title =
    plan.skipped.length > 0
      ? fmt(M.titleSome, {
          n: formatNumber(n),
          m: formatNumber(n + plan.skipped.length),
          project,
        })
      : plural(n, { one: M.titleOne, other: M.title }, { project });

  const pairs = sortColumns(source.columns)
    .filter((c) => tasks.some((t) => t.columnId === c.id))
    .map((c) =>
      fmt(M.statusPair, {
        from: c.name,
        to: mapColumnByCategory(target.columns, c.category)?.name ?? LS.move.aStatus,
      }),
    );
  const lines = pairs.length ? [fmt(M.status, { list: pairs.join(', ') })] : [];
  const subtasks = countSubtasksOf(tasks, input.tasks);
  if (subtasks > 0) lines.push(plural(subtasks, { one: M.subtasksOne, other: M.subtasks }));
  const topLevel = tasks.filter((t) => t.parentId).length;
  if (topLevel > 0) lines.push(plural(topLevel, { one: M.topLevelOne, other: M.topLevel }));

  // Subtasks too: they lose the same things.
  const ids = new Set(tasks.map((t) => t.id));
  const all = [
    ...tasks,
    ...input.tasks.filter(
      (t) => !ids.has(t.id) && !t.deletedAt && (t.ancestorIds ?? []).some((id) => ids.has(id)),
    ),
  ];
  const unique = (names: string[]) => [...new Set(names)].join(', ');
  const tags = unique(
    all.flatMap((t) => mapTagsByName(t.tagIds ?? [], source.tags, target.tags).droppedTagNames),
  );
  if (tags) lines.push(fmt(LS.move.tags, { project, tags }));
  const fields = unique(
    all.flatMap((t) => droppedFieldNames(t.fields, source.fieldDefs, target.fieldDefs)),
  );
  if (fields) lines.push(fmt(LS.move.fields, { project, fields }));
  const outside = [...new Set(all.flatMap((t) => t.assigneeIds))].filter(
    (id) => !target.memberIds.includes(id),
  );
  if (outside.length === 1)
    lines.push(fmt(M.person, { name: input.nameOf(outside[0] as string), project }));
  else if (outside.length > 1)
    lines.push(fmt(M.people, { n: formatNumber(outside.length), project }));
  if (all.some((t) => (t.mirrorCount ?? 0) > 0)) lines.push(M.linked);
  return { title, lines };
}

/** Why the server could not move a task (its codes; an unknown one: something went wrong). */
export function moveReason(code: string): string {
  const R = BKS.moveJob.reason;
  return code in R ? R[code as keyof typeof R] : R.failed;
}

/** How many tasks a message names. */
const NAMED = 3;

/** The end of a job: "Moved 247 tasks to Garden. 3 couldn't be moved." and which. */
export function moveResult(
  job: { done: number; failed: number; toProjectName: string },
  failures: readonly { title: string; code: string }[],
): { text: string; detail: string | null } {
  const M = BKS.moveJob;
  const moved = plural(
    job.done,
    { one: M.movedOne, other: M.moved },
    { project: job.toProjectName },
  );
  if (job.failed === 0) return { text: moved, detail: null };
  const failed = plural(job.failed, { one: M.failedOne, other: M.failed });
  const named = failures
    .slice(0, NAMED)
    .map((f) => [f.title, moveReason(f.code)].filter(Boolean).join(': '));
  const rest = job.failed - named.length;
  if (named.length > 0 && rest > 0) named.push(fmt(M.andMore, { n: formatNumber(rest) }));
  return { text: `${moved}. ${failed}`, detail: named.length ? named.join('\n') : null };
}
