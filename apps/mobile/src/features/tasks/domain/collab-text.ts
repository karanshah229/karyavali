import { fmt } from '@/i18n';

import { CS } from '../collab-strings';

/** Sentences built from people and tasks (T3 assignees, T13, Complete for everyone). Pure. */

export type BlockerInfo = { title: string; shortId: string | null; statusName: string | null };

/**
 * T13 body: one blocker with ID and status, a list for 2+, "a task you can't see" for blockers
 * this phone cannot read (`null` entries).
 */
export function blockedBody(taskTitle: string, blockers: readonly (BlockerInfo | null)[]): string {
  const visible = blockers.filter((b): b is BlockerInfo => b !== null);
  const n = blockers.length;
  if (n <= 1) {
    const b = visible[0];
    if (!b) return fmt(CS.blocked.hidden, { task: taskTitle });
    if (b.shortId && b.statusName)
      return fmt(CS.blocked.one, {
        task: taskTitle,
        blocker: b.title,
        id: b.shortId,
        status: b.statusName,
      });
    return fmt(CS.blocked.oneNoId, { task: taskTitle, blocker: b.title });
  }
  if (visible.length === 0) return fmt(CS.blocked.hiddenMany, { task: taskTitle, n });
  const names = visible.map((b) => b.title);
  const rest = n - Math.min(2, names.length);
  const list =
    names.length === 1
      ? fmt(CS.blocked.listOneMore, { a: names[0] ?? '', n: rest })
      : rest > 0
        ? fmt(CS.blocked.listMore, { a: names[0] ?? '', b: names[1] ?? '', n: rest })
        : fmt(CS.blocked.listTwo, { a: names[0] ?? '', b: names[1] ?? '' });
  return fmt(CS.blocked.many, { task: taskTitle, n, list });
}

/** "Rajesh hasn't marked their part done." / "2 people haven't marked their part done." */
export function notDoneLine(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return fmt(CS.everyone.one, { name: names[0] ?? '' });
  return fmt(CS.everyone.many, { n: names.length });
}

/** "Amit", "Amit, Rajesh", "Amit, Rajesh +2" (12.4.2 row text). */
export function assigneeNames(names: readonly string[]): string {
  if (names.length <= 2) return names.join(', ');
  return fmt(CS.assignees.more, { names: names.slice(0, 2).join(', '), n: names.length - 2 });
}

/** "Amit", "Amit and Rajesh", "Amit, Rajesh and Priya" (screen reader). */
export function spokenList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return fmt(CS.assignees.and, {
    a: names.slice(0, -1).join(', '),
    b: names[names.length - 1] ?? '',
  });
}
