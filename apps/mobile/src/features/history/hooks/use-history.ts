import * as React from 'react';

import { millis } from '@/data/mappers';
import type { HistoryEvent as DataHistoryEvent, ProjectDoc, TaskDoc } from '@/data/types';
import { useContactsStore } from '@/features/contacts/stores/contacts';
import { useNow } from '@/features/tasks/hooks/use-now';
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

/**
 * Display names for History actors: the profile name of people matched from contacts (L2 falls
 * back to it). M1 is solo, so this is mostly "You"; M2 replaces it with the people directory.
 */
function useNameOf(): (personId: string) => string | null {
  const matches = useContactsStore((s) => s.matches);
  return React.useMemo(() => {
    const byPerson = new Map<string, string>();
    for (const m of Object.values(matches))
      if (m.displayName) byPerson.set(m.personId, m.displayName);
    return (personId: string) => byPerson.get(personId) ?? null;
  }, [matches]);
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
}: UseHistoryGroupsArgs): {
  groups: HistoryGroup[];
  total: number;
} {
  const viewerId = useAuthStore((s) => s.pid);
  const nameOf = useNameOf();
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
    };
    const serverEvents = events.map(toFormatterEvent).filter((e) => matchesFilter(e, filter));
    const all = historySentences(serverEvents, ctx);
    const server = limit ? all.slice(0, limit) : all;
    const pendingEvents = showPending
      ? localChangesToEvents(local, viewerId).filter((e) => matchesFilter(e, filter))
      : [];
    const pending = historySentences(pendingEvents, ctx);
    return { groups: buildHistoryGroups(server, pending, nowMs, byDay), total: all.length };
  }, [viewerId, nameOf, project, events, filter, limit, showPending, local, byDay, nowMs]);
}
