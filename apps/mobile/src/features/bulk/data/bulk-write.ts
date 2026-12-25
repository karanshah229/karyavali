/**
 * Writes one bulk change (KD-48, RFC section 4): the record first, then the tasks in groups of
 * `BULK_BATCH` per project. Nothing is awaited: Firestore applies every group on this phone at
 * once and keeps the unsent ones in its own queue, so a change made offline, or cut off by closing
 * the app, is finished the next time the app is open and online.
 *
 * The record is a write of its own, before the first group: a refused group then never takes the
 * record with it, and the server can always tell that the other tasks belong together.
 *
 * A group is all or nothing. When one is refused, its tasks are read again, those still allowed
 * are written again (in halves, so one bad task doesn't hold back the rest), and what is left is
 * reported with "Try again".
 */
import {
  arrayRemove,
  arrayUnion,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type FieldValue,
} from '@react-native-firebase/firestore';
import { AccessibilityInfo } from 'react-native';

import {
  BULK_BATCH,
  BULK_PROGRESS_FROM,
  buildBulkChange,
  bulkPatch,
  bulkTargetColumn,
  COL,
  dueAfter,
  isValidOrderKey,
  keysBetween,
  paths,
  planBulk,
  tagsAfter,
  type BulkAction,
  type BulkFields,
  type BulkItem,
  type ListWrites,
  type Member,
  type Project,
  type Task,
  type TimestampLike,
} from '@karyavali/shared';

import { toast } from '@/components/ui/toast';
import { localNoonOfDay, taskDueMs } from '@/data/dates';
import { guardUntilSaved } from '@/data/local-save';
import { toProjectDoc, toTaskDoc } from '@/data/mappers';
import { roleOf } from '@/data/members';
import { newId } from '@/data/mutations';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { commit } from '@/data/write';
import { useLocalChanges, type LocalChange } from '@/features/history/stores/local-changes';
import { MS } from '@/features/members/strings';
import { fmt, formatNumber, plural } from '@/i18n';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';
import { trackWrite } from '@/stores/pending-writes';

import { selectionKey } from '../selection';
import { BKS } from '../strings';

/** A selected task with what this phone knows about its project. */
export type BulkTask = Omit<BulkItem<TimestampLike>, 'task' | 'project'> & {
  task: TaskDoc;
  project: ProjectDoc | null;
};

export type BulkRequest = {
  action: BulkAction;
  /** The Status to move to (`action` "status"). */
  columnId?: string | null;
  /** Who to add or take off (`action` "assign", "unassign"). */
  personIds?: readonly string[];
  /** The new value (`action` "due", "priority", "tags"). */
  fields?: BulkFields;
  /** `planBulk().change`. */
  items: readonly BulkTask[];
  /** `planBulk().skipped.length`, for the message. */
  skipped: number;
  /** The tasks this phone has of a project (for the place at the end of the Status). */
  tasksIn(projectId: string): readonly TaskDoc[];
  /** "Try again": select the tasks that could not be changed. Absent: no button. */
  onTryAgain?(keys: string[]): void;
  /** Assign: some of these people are not on Karyavali yet, so the message offers an invite. */
  onInvite?(): void;
};

type Write = { item: BulkTask; order: string };

const LISTS: ListWrites = {
  add: (ids) => arrayUnion(...ids),
  remove: (ids) => arrayRemove(...ids),
};

const toTime = (ms: number) => Timestamp.fromMillis(ms);
const now = (): FieldValue => serverTimestamp();
const ref = (path: string) => doc(db(), path);

export function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Order keys: the changed tasks go to the end of their new Status, in the order selected. */
export function bulkOrders(
  request: Pick<BulkRequest, 'action' | 'columnId' | 'items' | 'tasksIn'>,
  pid: string,
): Write[] {
  const target = (item: BulkTask) => bulkTargetColumn(request.action, item, pid, request.columnId);
  const byPlace = new Map<string, BulkTask[]>();
  for (const item of request.items) {
    const column = target(item);
    if (!column) continue;
    const place = `${item.task.projectId}/${column}`;
    byPlace.set(place, [...(byPlace.get(place) ?? []), item]);
  }
  const orders = new Map<BulkTask, string>();
  for (const list of byPlace.values()) {
    const first = list[0] as BulkTask;
    const column = target(first);
    let last: string | null = null;
    for (const t of request.tasksIn(first.task.projectId))
      if (t.columnId === column && isValidOrderKey(t.order) && (last === null || t.order > last))
        last = t.order;
    keysBetween(last, null, list.length).forEach((key, i) => orders.set(list[i] as BulkTask, key));
  }
  return request.items.map((item) => ({ item, order: orders.get(item) ?? item.task.order }));
}

/** History's "Waiting to sync" for Assign, Unassign and Unassign me: one entry per person. */
function localPeople({ action, personIds = [] }: BulkRequest, item: BulkTask, pid: string) {
  const added = action === 'assign';
  const ids = action === 'unassign_me' ? [pid] : added || action === 'unassign' ? personIds : [];
  return ids
    .filter((id) => item.task.assigneeIds.includes(id) !== added)
    .map((id): LocalChangeInput => ({
      type: added ? 'assignee_added' : 'assignee_removed',
      field: 'assigneeIds',
      old: added ? null : id,
      new: added ? id : null,
      meta: !added && id === pid ? { self: true } : null,
    }));
}

/** The same for Due date, Priority and Tags; shapes as in tasks/data/task-actions. */
function localFields({ action, fields = {} }: BulkRequest, item: BulkTask): LocalChangeInput[] {
  const { task, project } = item;
  const changed = (
    field: string,
    old: unknown,
    next: unknown,
    meta: LocalChange['meta'] = null,
  ): LocalChangeInput => ({ type: 'field_changed', field, old, new: next, meta });
  if (action === 'priority')
    return [changed('priority', task.priority ?? null, fields.priority ?? null)];
  if (action === 'due') {
    const next = fields.due && dueAfter(task, fields.due);
    if (!next) return [];
    return [
      changed('dueAt', taskDueMs(task), next.hasTime ? next.atMs : localNoonOfDay(next.day), {
        oldHasTime: task.dueHasTime === true,
        newHasTime: next.hasTime,
      }),
    ];
  }
  if (action !== 'tags' || !fields.tags) return [];
  const before = task.tagIds ?? [];
  const after = tagsAfter(before, fields.tags);
  const tag = (id: string, added: boolean): LocalChangeInput => ({
    type: added ? 'tag_added' : 'tag_removed',
    field: 'tagIds',
    old: added ? null : id,
    new: added ? id : null,
    meta: { tagId: id, name: project?.tags[id]?.name ?? null },
  });
  return [
    ...after.filter((id) => !before.includes(id)).map((id) => tag(id, true)),
    ...before.filter((id) => !after.includes(id)).map((id) => tag(id, false)),
  ];
}

/** What History shows under "Waiting to sync" (the same shape as one task's change). */
function localChange(request: BulkRequest, item: BulkTask, pid: string): LocalChangeInput | null {
  const to = bulkTargetColumn(request.action, item, pid, request.columnId);
  const columns = item.project?.columns ?? [];
  const oldCol = columns.find((c) => c.id === item.task.columnId);
  const newCol = columns.find((c) => c.id === to);
  const { action } = request;
  if (action === 'archive' || action === 'unarchive') {
    const archived = action === 'archive';
    const type = archived ? 'task_archived' : 'task_unarchived';
    return { type, field: 'archived', old: !archived, new: archived, meta: null };
  }
  if (action === 'restore')
    return { type: 'task_restored', field: 'deletedAt', old: null, new: null, meta: null };
  if (!newCol || newCol.id === item.task.columnId) return null;
  return {
    type: 'status_moved',
    field: 'columnId',
    old: item.task.columnId,
    new: newCol.id,
    meta: {
      oldName: oldCol?.name ?? null,
      newName: newCol.name,
      oldCategory: oldCol?.category ?? null,
      newCategory: newCol.category,
    },
  };
}
type LocalChangeInput = Omit<LocalChange, 'id'>;

const FRESH = { pending: false, fromCache: false };
type ProjectAgain = Pick<BulkTask, 'project' | 'role'>;

/** A project and my role there, read again. Someone who only has the task can't read either. */
async function readProjectAgain(item: BulkTask, pid: string): Promise<ProjectAgain> {
  const { projectId } = item.task;
  const project = await getDoc(ref(paths.project(projectId))).then(
    (p) =>
      p.data() ? toProjectDoc(projectId, p.data() as Partial<Project<TimestampLike>>, FRESH) : null,
    () => (item.role === null ? item.project : null),
  );
  const member =
    item.role === null || project?.ownerId === pid
      ? null
      : await getDoc(ref(paths.member(projectId, pid))).then(
          (m) => (m.data() ?? null) as Pick<Member, 'role'> | null,
          () => null,
        );
  return { project, role: roleOf(pid, project, member) };
}

/** Reads tasks of one project again (a refused group). Null: gone, or no longer visible. */
async function readAgain(
  action: BulkAction,
  items: readonly BulkTask[],
  pid: string,
): Promise<(BulkTask | null)[]> {
  // For these a deleted task is not gone: `planBulk` says what is left to do.
  const deletedToo = action === 'delete' || action === 'restore';
  const first = items[0];
  if (!first) return [];
  const project = readProjectAgain(first, pid);
  return Promise.all(
    items.map(async ({ task: { projectId, id } }) => {
      try {
        const snap = await getDoc(ref(paths.task(projectId, id)));
        const data = snap.data() as Partial<Task<TimestampLike>> | undefined;
        if (!data || data.movedTo || (data.deletedAt && !deletedToo)) return null;
        return { task: toTaskDoc(projectId, id, data, FRESH), ...(await project) };
      } catch {
        return null;
      }
    }),
  );
}

/**
 * These tasks as they are now, for a change that starts later than it was asked for. Ones that are
 * gone are left out.
 */
export async function readTasksAgain(
  action: BulkAction,
  items: readonly BulkTask[],
): Promise<BulkTask[]> {
  const pid = useAuthStore.getState().pid;
  if (!pid) return [];
  const byProject = new Map<string, BulkTask[]>();
  for (const i of items)
    byProject.set(i.task.projectId, [...(byProject.get(i.task.projectId) ?? []), i]);
  const read = await Promise.all([...byProject.values()].map((l) => readAgain(action, l, pid)));
  return read.flat().filter((i): i is BulkTask => i !== null);
}

function doneWords(action: BulkAction): { one: string; other: string } {
  const R = BKS.result;
  switch (action) {
    case 'archive':
      return { one: R.archivedOne, other: R.archived };
    case 'delete':
      return { one: R.deletedOne, other: R.deleted };
    case 'unarchive':
    case 'restore':
      return { one: R.restoredOne, other: R.restored };
    default:
      return { one: R.changedOne, other: R.changed };
  }
}

/** The end of one bulk change: what the message says, and which tasks "Try again" selects. */
export function resultText(
  action: BulkAction,
  changed: number,
  skipped: number,
  failed: number,
): string {
  const R = BKS.result;
  const done = plural(changed, doneWords(action));
  if (failed > 0) return `${done}. ${plural(failed, { one: R.failedOne, other: R.failed })}`;
  return skipped > 0 ? `${done} · ${fmt(R.skipped, { n: formatNumber(skipped) })}` : done;
}

export function startBulkChange(request: BulkRequest): void {
  const pid = useAuthStore.getState().pid;
  const total = request.items.length;
  if (!pid || total === 0) return;
  const bulkId = newId(COL.projects);
  const record = ref(paths.bulkChange(pid, bulkId));
  const toastId = `bulk-${bulkId}`;
  const label = 'Change tasks';

  commit(
    setDoc(
      record,
      buildBulkChange({ action: request.action, expected: total }, now()) as DocumentData,
    ),
    { label },
  );

  let expected = total;
  let settled = 0;
  const failed: string[] = [];

  /** These will never be written: the server stops waiting for them. */
  const giveUp = (keys: string[], count = keys.length) => {
    if (count === 0) return;
    failed.push(...keys);
    useLocalChanges.getState().clearMany(keys);
    expected -= count;
    commit(updateDoc(record, { expected, updatedAt: now() }), { label });
  };

  const showSaving = () =>
    toast(fmt(BKS.result.saving, { done: formatNumber(settled), n: formatNumber(total) }), {
      id: toastId,
      duration: Infinity,
    });

  const showResult = () => {
    const text = resultText(request.action, total - failed.length, request.skipped, failed.length);
    const again = failed.length > 0 ? request.onTryAgain : undefined;
    toast(text, {
      id: toastId,
      // A failure stays until it is read; everything else goes by itself.
      duration: failed.length > 0 ? Infinity : request.onInvite ? 10_000 : 4000,
      ...(!again && request.onInvite
        ? { action: { label: MS.banner.sendInvite, onClick: request.onInvite } }
        : {}),
      ...(again
        ? {
            action: {
              label: BKS.result.tryAgain,
              onClick: () => {
                toast.dismiss(toastId);
                again([...failed]);
              },
            },
          }
        : {}),
    });
    AccessibilityInfo.announceForAccessibility(text);
  };

  const done = (count: number) => {
    settled += count;
    if (settled < total) {
      if (total > BULK_PROGRESS_FROM) showSaving();
    } else if (total > BULK_PROGRESS_FROM || failed.length > 0) showResult();
  };

  const write = (writes: readonly Write[]): Promise<void> => {
    const batch = writeBatch(db());
    for (const { item, order } of writes)
      batch.update(
        ref(paths.task(item.task.projectId, item.task.id)),
        bulkPatch<unknown>(
          request.action,
          item,
          {
            pid,
            bulkId,
            order,
            columnId: request.columnId ?? null,
            personIds: request.personIds,
            fields: request.fields,
            toTime,
            lists: LISTS,
          },
          now(),
        ) as DocumentData,
      );
    const sent = batch.commit();
    // Every group, not only the record: a large change takes seconds to store in a browser (KD-70).
    guardUntilSaved();
    return trackWrite(sent);
  };

  /** One group; `checked`: its tasks were read again after a refusal. */
  const save = async (writes: readonly Write[], checked: boolean): Promise<void> => {
    if (writes.length === 0) return;
    try {
      await write(writes);
      done(writes.length);
      return;
    } catch {
      // Refused: below.
    }
    if (!checked) {
      const fresh = await readAgain(
        request.action,
        writes.map((w) => w.item),
        pid,
      );
      const orderOf = new Map(writes.map((w) => [selectionKey(w.item.task), w.order]));
      const readable = fresh.filter((i): i is BulkTask => i !== null);
      const plan = planBulk(request.action, readable, {
        pid,
        columnId: request.columnId ?? null,
        personIds: request.personIds,
        fields: request.fields,
      });
      const keep = plan.change.map((item) => ({
        item,
        order: orderOf.get(selectionKey(item.task)) ?? item.task.order,
      }));
      const kept = new Set([...plan.change, ...plan.same].map((i) => selectionKey(i.task)));
      giveUp([...orderOf.keys()].filter((k) => !kept.has(k)));
      // Someone else already made this change: nothing to write, nothing failed.
      giveUp([], plan.same.length);
      done(writes.length - keep.length);
      await save(keep, true);
      return;
    }
    if (writes.length === 1) {
      giveUp(writes.map((w) => selectionKey(w.item.task)));
      done(1);
      return;
    }
    const half = Math.ceil(writes.length / 2);
    await Promise.all([save(writes.slice(0, half), true), save(writes.slice(half), true)]);
  };

  const history: Record<string, LocalChangeInput[]> = {};
  for (const item of request.items) {
    const change = localChange(request, item, pid);
    const list = change
      ? [change]
      : [...localPeople(request, item, pid), ...localFields(request, item)];
    if (list.length > 0) history[selectionKey(item.task)] = list;
  }
  useLocalChanges.getState().recordMany(history);

  const byProject = new Map<string, Write[]>();
  for (const w of bulkOrders(request, pid)) {
    const list = byProject.get(w.item.task.projectId);
    if (list) list.push(w);
    else byProject.set(w.item.task.projectId, [w]);
  }
  if (total > BULK_PROGRESS_FROM) showSaving();
  else showResult();
  for (const writes of byProject.values())
    for (const group of chunk(writes, BULK_BATCH)) void save(group, false);
}
