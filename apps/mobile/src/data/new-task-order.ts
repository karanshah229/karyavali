import { keyBetween } from '@karyavali/shared';

/**
 * Where a new task goes: after the last one. The screen works that out from the tasks it can see,
 * but the list can lag behind: on a slow or busy device the task added a moment ago is not in it
 * yet, or the list is still loading. Tasks added meanwhile would all get the same place and so
 * show in a random order (KD-84). The last place given out in this session is remembered per
 * status (or parent, for subtasks), and a new task always goes after it.
 */
const lastGiven = new Map<string, string>();

export function appendOrder(scope: string, order: string): string {
  const last = lastGiven.get(scope);
  const next = last !== undefined && last >= order ? keyBetween(last, null) : order;
  lastGiven.set(scope, next);
  return next;
}
