import * as React from 'react';

import { useBoardTasks, type TaskDoc } from '@/data';
import { useIsOnline } from '@/hooks/use-network';

import { lacksSubtasks } from '../domain/m3-flows';

/** How long "Make a copy" waits for the server before it goes on with what is stored here. */
export const COPY_WAIT_MS = 10_000;

/**
 * The subtasks "Make a copy" takes along (any depth), and whether they are all here (KD-65). What
 * is stored on this device can be a part of them, so the sheet waits for the server's answer. It
 * never waits forever: not once offline, not when loading fails, and COPY_WAIT_MS at most.
 */
export function useCopySubtasks(open: boolean, task: TaskDoc, taskOnly: boolean) {
  const online = useIsOnline();
  // Someone who only has access to this task can't read the project's tasks.
  const active = open && !taskOnly;
  const { data, loading, error, answered } = useBoardTasks(active ? task.projectId : null);
  const subtasks = React.useMemo(
    () =>
      data.filter(
        (t) => !t.deletedAt && t.kind !== 'mirror' && (t.ancestorIds ?? []).includes(task.id),
      ),
    [data, task.id],
  );

  const [gaveUp, setGaveUp] = React.useState(false);
  const [wasActive, setWasActive] = React.useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    setGaveUp(false);
  }
  const unanswered = active && !answered && !error;
  React.useEffect(() => {
    if (!unanswered) return;
    const timer = setTimeout(() => setGaveUp(true), COPY_WAIT_MS);
    return () => clearTimeout(timer);
  }, [unanswered]);

  // Offline, what is stored here still takes a moment to arrive.
  const waiting = unanswered && !gaveUp && (online || loading);
  return {
    subtasks,
    waiting,
    /** Not waiting any more, and some may be missing. */
    incomplete:
      active && !waiting && !answered && (loading || !!error || lacksSubtasks([task, ...subtasks])),
  };
}
