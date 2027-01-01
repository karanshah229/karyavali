import * as React from 'react';

import { useSubtasks, useSubtasksSharedWithMe } from '@/data';
import type { TaskDoc } from '@/data/types';
import { useIsOnline } from '@/hooks/use-network';

/** Longest wait for the server before a message goes without the subtasks that are not here. */
export const SHARE_SUBTASKS_MS = 5000;

export type ShareSubtasks = {
  /** Open subtasks I can see, in their order. */
  titles: readonly string[];
  /** More may come in a moment: don't send yet. */
  waiting: boolean;
  /** Not waiting any more, and some are missing. */
  incomplete: boolean;
};

/**
 * What a share template says about the subtasks ({subtasks}, KD-98): the direct ones, as on the
 * task's page, without done and archived ones. This device may have only a part of them, so they
 * are compared with the number the server counted (`subtaskCount`: direct ones, done and archived
 * included). Offline nothing is waited for.
 */
export function useShareSubtasks(task: TaskDoc, taskOnly: boolean): ShareSubtasks {
  const online = useIsOnline();
  const all = useSubtasks(task.projectId, taskOnly ? null : task.id);
  const shared = useSubtasksSharedWithMe(task.projectId, task.id, taskOnly);
  const { data, loading, error, answered } = taskOnly ? shared : all;
  const titles = React.useMemo(
    () =>
      data
        .filter(
          (t) => t.statusCategory !== 'done' && !t.archived && !t.deletedAt && t.kind !== 'mirror',
        )
        .map((t) => t.title),
    [data],
  );
  const lacking = data.length < (task.subtaskCount ?? 0);
  const known = !!answered || (!loading && !lacking);

  const [gaveUp, setGaveUp] = React.useState(false);
  React.useEffect(() => {
    if (known) return;
    const timer = setTimeout(() => setGaveUp(true), SHARE_SUBTASKS_MS);
    return () => clearTimeout(timer);
  }, [known]);

  // Offline, what is stored here still takes a moment to arrive.
  const waiting = !known && !error && !gaveUp && (online || loading);
  const incomplete = !known && !waiting && lacking;
  return React.useMemo(() => ({ titles, waiting, incomplete }), [titles, waiting, incomplete]);
}
