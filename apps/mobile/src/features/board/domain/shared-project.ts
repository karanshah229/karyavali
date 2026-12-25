import type { Column } from '@karyavali/shared';

import { DEFAULT_FILTERS, groupByColumn } from '@/data/board';
import type { TaskDoc } from '@/data/types';

export type SharedSection = { column: Column; tasks: TaskDoc[] };

/**
 * KD-79, a project opened with tasks only: one section per Status that has some, subtasks
 * included. In a section a task comes right before the subtasks below it.
 */
export function sharedSections(
  columns: readonly Column[],
  tasks: readonly TaskDoc[],
  nowMs: number,
): SharedSection[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  /** Place in the tree of visible tasks: every step is an order key and an id. */
  const place = (task: TaskDoc): string[] => {
    const steps: string[] = [];
    const seen = new Set<string>();
    for (
      let t: TaskDoc | undefined = task;
      t && !seen.has(t.id);
      t = t.parentId ? byId.get(t.parentId) : undefined
    ) {
      seen.add(t.id);
      steps.unshift(t.order, t.id);
    }
    return steps;
  };
  const places = new Map(tasks.map((t) => [t.id, place(t)]));
  return groupByColumn(columns, tasks, DEFAULT_FILTERS, nowMs)
    .filter((g) => g.tasks.length > 0)
    .map((g) => ({
      column: g.column,
      tasks: [...g.tasks].sort((a, b) => compare(places.get(a.id)!, places.get(b.id)!)),
    }));
}

function compare(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i]! < b[i]! ? -1 : 1;
  return a.length - b.length;
}
