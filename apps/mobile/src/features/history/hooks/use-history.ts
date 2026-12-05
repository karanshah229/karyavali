import * as React from 'react';

import { millis } from '@/data/mappers';
import type { HistoryEvent as DataHistoryEvent, ProjectDoc, TaskDoc } from '@/data/types';
import { useNow } from '@/features/tasks/hooks/use-now';
import { usePeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { useIsOnline } from '@/hooks/use-network';
import { useAuthStore } from '@/stores/auth';

import { buildHistoryGroups, type HistoryGroup } from '../domain/history-groups';
import {
  historySentences,
  matchesFilter,
  type HistoryEvent,
  type HistoryFilter,
  type SentenceContext,
} from '../domain/history-sentences';
import {
  localChangesToEvents,
  taskKey,
  useLocalChanges,
  useTaskLocalChanges,
} from '../stores/local-changes';

/** Maps a data-layer audit event to the formatter's shape (server time in ms). */
export function toFormatterEvent(e: DataHistoryEvent): HistoryEvent {
  return {
    id: e.id,
    atMs: millis(e.at ?? null),
    actorId: e.actorId,
    actorKind: e.actorKind,
    type: e.type,
    field: e.field,
    old: e.old,
    new: e.new,
    meta: e.meta,
  };
}

/** People named by History events: actors, assignees, reply targets, joined people. */
export function historyPersonIds(events: readonly DataHistoryEvent[]): string[] {
  const ids = new Set<string>();
  for (const e of events) {
    if (e.actorId) ids.add(e.actorId);
    if (e.type === 'assignee_added' && typeof e.new === 'string') ids.add(e.new);
    if (e.type === 'assignee_removed' && typeof e.old === 'string') ids.add(e.old);
    for (const k of ['personId', 'parentAuthorId'])
      if (typeof e.meta?.[k] === 'string') ids.add(e.meta[k] as string);
  }
  return [...ids];
}

/** L2 display names for History (contact name, else profile name, else masked number). */
function useNameOf(events: readonly DataHistoryEvent[]): (personId: string) => string | null {
  const directory = usePeopleDirectory(historyPersonIds(events));
  return React.useCallback((personId: string) => directory.person(personId).name, [directory]);
}

/** True once `value` has stayed true for `ms` (avoids a "Waiting to sync" flash while online). */
function useSettledTrue(value: boolean, ms: number): boolean {
  const [settled, setSettled] = React.useState(false);
  React.useEffect(() => {
    if (!value) return;
    const t = setTimeout(() => setSettled(true), ms);
    return () => {
      clearTimeout(t);
      setSettled(false);
    };
  }, [value, ms]);
  return value && settled;
}

type UseHistoryGroupsArgs = {
  task: TaskDoc;
  project: ProjectDoc | null;
  events: readonly DataHistoryEvent[];
  byDay: boolean;
  filter?: HistoryFilter;
  /** Max server sentences (T3 shows the latest 20). */
  limit?: number;
  /** Short ID of another task by id (blockers in "while it was blocked by {ID}"). */
  taskLabel?: (taskId: string) => string | null;
};

/**
 * History for a task as display groups: local unsynced changes under "Waiting to sync", then the
 * server's audit entries as §16.3 sentences.
 */
export function useHistoryGroups({
  task,
  project,
  events,
  byDay,
  filter = 'all',
  limit,
  taskLabel,
}: UseHistoryGroupsArgs): {
  groups: HistoryGroup[];
  total: number;
} {
  const viewerId = useAuthStore((s) => s.pid);
  const nameOf = useNameOf(events);
  const online = useIsOnline();
  const local = useTaskLocalChanges(task.projectId, task.id);
  // Show local entries when offline at once, otherwise only if the write is slow to confirm.
  const showPending = useSettledTrue(task.pending, 1000) || (!online && local.length > 0);

  // Drop local entries once the server has the changes (pending cleared, served by the server).
  React.useEffect(() => {
    if (!task.pending && !task.fromCache && local.length > 0)
      useLocalChanges.getState().clear(taskKey(task.projectId, task.id));
  }, [task.pending, task.fromCache, task.projectId, task.id, local.length]);

  const nowMs = useNow();
  return React.useMemo(() => {
    const ctx: SentenceContext = {
      viewerId,
      nameOf,
      columns: project?.columns ?? [],
      tags: project?.tags ?? {},
      nowMs,
      ...(taskLabel ? { taskLabel } : {}),
      fieldName: (id: string) => project?.fieldDefs?.[id]?.name ?? null,
    };
    const serverEvents = events.map(toFormatterEvent).filter((e) => matchesFilter(e, filter));
    const all = historySentences(serverEvents, ctx);
    const server = limit ? all.slice(0, limit) : all;
    const pendingEvents = showPending
      ? localChangesToEvents(local, viewerId).filter((e) => matchesFilter(e, filter))
      : [];
    const pending = historySentences(pendingEvents, ctx);
    return { groups: buildHistoryGroups(server, pending, nowMs, byDay), total: all.length };
  }, [
    viewerId,
    nameOf,
    project,
    events,
    filter,
    limit,
    showPending,
    local,
    byDay,
    nowMs,
    taskLabel,
  ]);
}
