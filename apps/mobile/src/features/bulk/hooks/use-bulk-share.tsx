import * as React from 'react';

import { shareVariablesIn } from '@karyavali/shared';

import { fetchTask, useRelations } from '@/data';
import {
  usePersonDirectory,
  type PersonDirectory,
} from '@/features/members/hooks/use-person-directory';
import { ShareListSheet } from '@/features/tasks/components/share-list-sheet';
import { ShareSheet, type ShareSheetHandle } from '@/features/tasks/components/share-sheet';
import { shareInfoOf, shareRecipientsOf } from '@/features/tasks/domain/share-info';
import { taskDeepLink } from '@/features/tasks/domain/whatsapp-message';
import { useShareSubtasks, type ShareSubtasks } from '@/features/tasks/hooks/use-share-subtasks';
import { shareStrings as SS } from '@/features/tasks/share-strings';
import { plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { BKS } from '../strings';

import type { BulkTask } from '../data/bulk-write';

/** Longest wait for the titles of the tasks that block a shared task. */
export const BLOCKERS_MS = 1500;

/**
 * Share the ticked tasks on WhatsApp (KD-89), of any projects, for everyone who can see them. One
 * ticked task opens T11 as its own page does; two or more give each person one message with their
 * tasks. Linked tasks have no Share, here as on their page. The tasks stay ticked until something
 * was shared and the sheet is closed.
 */
export function useBulkShare({ items, stop }: { items: readonly BulkTask[]; stop(): void }) {
  const pid = useAuthStore((s) => s.pid) ?? '';
  const directory = usePersonDirectory(
    React.useMemo(() => [...new Set(items.flatMap((i) => i.task.assigneeIds))], [items]),
  );
  // As they were when the sheet opened: a change by someone else must not alter a list being sent.
  const [asked, setAsked] = React.useState<readonly BulkTask[] | null>(null);
  const onClose = (shared: boolean) => {
    setAsked(null);
    if (shared) stop();
  };
  const [only] = asked ?? [];
  return {
    allowed: items.some((i) => i.task.kind !== 'mirror'),
    open: () => setAsked(items),
    element: !asked ? null : asked.length === 1 && only ? (
      <ShareOne item={only} pid={pid} directory={directory} onClose={onClose} />
    ) : (
      <ShareMany items={asked} pid={pid} directory={directory} onClose={onClose} />
    ),
  };
}

type ShareProps = {
  pid: string;
  directory: PersonDirectory;
  onClose(shared: boolean): void;
};

function ShareMany({
  items,
  pid,
  directory,
  onClose,
}: ShareProps & { items: readonly BulkTask[] }) {
  const [now] = React.useState(() => Date.now());
  // What blocks the tasks, and their subtasks, are read only once a template says it (KD-98).
  const [readBlockers, setReadBlockers] = React.useState(false);
  const [blockers, setBlockers] = React.useState<Record<string, readonly string[]>>({});
  const blocked = readBlockers
    ? items.filter(({ task }) => task.kind !== 'mirror' && !!task.openBlockerIds?.length)
    : [];
  const [saysSubtasks, setSaysSubtasks] = React.useState(false);
  const [subtasks, setSubtasks] = React.useState<Record<string, ShareSubtasks>>({});
  const withSubtasks = saysSubtasks ? items.filter(({ task }) => task.kind !== 'mirror') : [];
  const linked = items.filter((i) => i.task.kind === 'mirror').length;
  const tasks = React.useMemo(
    () =>
      items
        .filter(({ task }) => task.kind !== 'mirror')
        .map(({ task, project }) => ({
          ...shareInfoOf(task, project, now),
          blockedBy: blockers[keyOf(task)] ?? [],
          subtasks: subtasks[keyOf(task)]?.titles ?? [],
          projectId: task.projectId,
          taskId: task.id,
          link: taskDeepLink(task.projectId, task.id),
          assigneeIds: task.assigneeIds,
          assigneeNames: task.assigneeIds.map((id) => ({
            personId: id,
            name: directory.get(id).name,
          })),
        })),
    [items, now, blockers, subtasks, directory],
  );
  const recipientOf = React.useCallback(
    (personId: string) => ({ personId, ...pickPerson(directory, personId) }),
    [directory],
  );
  return (
    <>
      {blocked.map(({ task }) => (
        <BlockerTitles
          key={keyOf(task)}
          task={task}
          onRead={(titles) => setBlockers((b) => ({ ...b, [keyOf(task)]: titles }))}
        />
      ))}
      {withSubtasks.map((item) => (
        <OpenSubtasks
          key={keyOf(item.task)}
          item={item}
          onRead={(read) => setSubtasks((s) => ({ ...s, [keyOf(item.task)]: read }))}
        />
      ))}
      <ShareListSheet
        tasks={tasks}
        viewerId={pid}
        recipientOf={recipientOf}
        notes={[
          ...(linked > 0
            ? [plural(linked, { one: BKS.skip.linked_taskOne, other: BKS.skip.linked_task })]
            : []),
          ...(withSubtasks.some(({ task }) => subtasks[keyOf(task)]?.incomplete)
            ? [SS.subtasksMissing]
            : []),
        ]}
        onTemplate={(body) => {
          const says = body === null ? [] : shareVariablesIn(body);
          if (says.includes('blockedBy')) setReadBlockers(true);
          setSaysSubtasks(says.includes('subtasks'));
        }}
        waiting={
          blocked.some(({ task }) => !blockers[keyOf(task)]) ||
          withSubtasks.some(({ task }) => subtasks[keyOf(task)]?.waiting !== false)
        }
        onClose={onClose}
      />
    </>
  );
}

/** Follows the open subtasks of one of several tasks; shows nothing. */
function OpenSubtasks({ item, onRead }: { item: BulkTask; onRead(read: ShareSubtasks): void }) {
  // No role: I am not in the project, only on the task.
  const subtasks = useShareSubtasks(item.task, item.role === null);
  const read = React.useEffectEvent(onRead);
  React.useEffect(() => read(subtasks), [subtasks]);
  return null;
}

const keyOf = (task: BulkTask['task']) => `${task.projectId}/${task.id}`;

/** Reads what blocks one of several tasks; shows nothing. */
function BlockerTitles({
  task,
  onRead,
}: {
  task: BulkTask['task'];
  onRead(titles: readonly string[]): void;
}) {
  const titles = useBlockerTitles(task);
  const read = React.useEffectEvent(onRead);
  React.useEffect(() => {
    if (titles) read(titles);
  }, [titles]);
  return null;
}

function pickPerson(directory: PersonDirectory, personId: string) {
  const { name, phoneE164, dormant } = directory.get(personId);
  return { name, phoneE164, dormant };
}

/** T11 for one ticked task, with what its own page would put in it. */
function ShareOne({
  item: { task, project, role },
  pid,
  directory,
  onClose,
}: ShareProps & { item: BulkTask }) {
  const sheet = React.useRef<ShareSheetHandle>(null);
  const [now] = React.useState(() => Date.now());
  const blockedBy = useBlockerTitles(task);
  const subtasks = useShareSubtasks(task, role === null);
  const ready = blockedBy !== null;
  React.useEffect(() => {
    if (ready) sheet.current?.present();
  }, [ready]);
  const info = React.useMemo(
    () => ({ ...shareInfoOf(task, project, now), blockedBy: blockedBy ?? [] }),
    [task, project, now, blockedBy],
  );
  return (
    <ShareSheet
      ref={sheet}
      projectId={task.projectId}
      taskId={task.id}
      info={info}
      subtasks={subtasks}
      recipients={shareRecipientsOf(
        task.assigneeIds.filter((id) => id !== pid),
        directory.get,
      )}
      assigneeNames={task.assigneeIds.map((id) => ({
        personId: id,
        name: directory.get(id).name,
      }))}
      deepLink={taskDeepLink(task.projectId, task.id)}
      statusId={task.columnId}
      onClose={onClose}
    />
  );
}

/** Titles of the open tasks that block this one, as far as I can see them; null while reading. */
function useBlockerTitles(task: BulkTask['task']): readonly string[] | null {
  const ids = task.openBlockerIds ?? [];
  const relations = useRelations(task.projectId, ids.length > 0 ? task.id : null);
  const [titles, setTitles] = React.useState<readonly string[] | null>(ids.length > 0 ? null : []);
  const waiting = titles === null;
  React.useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setTitles((t) => t ?? []), BLOCKERS_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  const read = React.useEffectEvent(async () => {
    const found = await Promise.all(
      ids.map((id) => {
        const relation = relations.data.find((r) => r.otherTaskId === id && !r.deletedAt);
        return relation ? fetchTask(relation.otherProjectId, id).catch(() => null) : null;
      }),
    );
    return found.flatMap((t) => (t && !t.deletedAt ? [t.title] : []));
  });
  const { loading } = relations;
  React.useEffect(() => {
    if (!waiting || loading) return;
    let active = true;
    void read().then((found) => {
      if (active) setTitles((t) => t ?? found);
    });
    return () => {
      active = false;
    };
  }, [waiting, loading]);
  return titles;
}
