import {
  collection,
  doc,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
} from '@react-native-firebase/firestore';

import {
  buildTimeLog,
  COL,
  deleteTimeLog,
  editTimeLog,
  paths,
  type TimeLog,
  type TimestampLike,
} from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { localDayKey } from './dates';
import { millis } from './mappers';
import { newId } from './mutations';
import { useLiveQuery } from './subscribe';
import { commit } from './write';

import type { ListState, SyncMeta } from './types';

/**
 * Time spent (M3, ux-spec 12A.13 T20): entries at projects/{p}/tasks/{t}/timeLogs/{id}. Live and
 * offline-first; writes go through `commit()` (label "Log time" so T20 can show a rejected entry).
 * The server keeps the task's `timeLoggedMinutes` / `timeByPerson` and writes History.
 */

export type TimeLogDoc = SyncMeta & {
  id: string;
  personId: string;
  minutes: number;
  note: string | null;
  workDate: string;
  createdAtMs: number | null;
  deleted: boolean;
};

/** Write label prefix; the entry id follows (`Log time:{logId}`) so T20 can show the error under it. */
export const TIME_LOG_WRITE_LABEL = 'Log time';
const labelFor = (logId: string) => `${TIME_LOG_WRITE_LABEL}:${logId}`;

/** The entry a write error belongs to, or null when it is not a time entry write. */
export function timeLogIdOfLabel(label: string): string | null {
  return label.startsWith(`${TIME_LOG_WRITE_LABEL}:`)
    ? label.slice(TIME_LOG_WRITE_LABEL.length + 1)
    : null;
}

export function toTimeLogDoc(
  id: string,
  d: Partial<TimeLog<TimestampLike>>,
  meta: SyncMeta,
): TimeLogDoc | null {
  if (typeof d.personId !== 'string' || typeof d.minutes !== 'number') return null;
  return {
    id,
    personId: d.personId,
    minutes: d.minutes,
    note: d.note ?? null,
    workDate: typeof d.workDate === 'string' ? d.workDate : '',
    createdAtMs: millis(d.createdAt ?? null),
    deleted: d.deletedAt != null,
    ...meta,
  };
}

/** Live entries of a task, newest work date first (deleted ones left out). */
export function useTimeLogs(projectId: string, taskId: string | null): ListState<TimeLogDoc> {
  const state = useLiveQuery(
    taskId ? `time-logs:${projectId}/${taskId}` : null,
    () =>
      query(
        collection(db(), `${paths.task(projectId, taskId as string)}/${COL.timeLogs}`),
        orderBy('workDate', 'desc'),
        orderBy('createdAt', 'desc'),
      ),
    (d, meta) => toTimeLogDoc(d.id, d.data() as Partial<TimeLog<TimestampLike>>, meta),
  );
  return { ...state, data: state.data.filter((l) => !l.deleted) };
}

function requirePid(): string {
  const pid = useAuthStore.getState().pid;
  if (!pid) throw new Error('Not signed in');
  return pid;
}

type TaskRef = { projectId: string; taskId: string };

/** "Log time". Throws ContractError on a bad duration, date or note (the sheet validates first). */
export function logTime(
  task: TaskRef,
  input: { minutes: number; workDate: string; note?: string | null },
  nowMs = Date.now(),
): string {
  const pid = requirePid();
  const data = buildTimeLog<unknown>(
    { personId: pid, ...input, todayKey: localDayKey(nowMs) },
    serverTimestamp(),
  );
  const id = newId(`${paths.task(task.projectId, task.taskId)}/${COL.timeLogs}`);
  commit(setDoc(doc(db(), paths.timeLog(task.projectId, task.taskId, id)), data as DocumentData), {
    label: labelFor(id),
    ...task,
  });
  return id;
}

/** "Save" while editing my entry. */
export function editTimeLogEntry(
  task: TaskRef,
  logId: string,
  changes: { minutes?: number; workDate?: string; note?: string | null },
  nowMs = Date.now(),
): void {
  const patch = editTimeLog<unknown>(requirePid(), changes, localDayKey(nowMs), serverTimestamp());
  commit(
    updateDoc(doc(db(), paths.timeLog(task.projectId, task.taskId, logId)), patch as DocumentData),
    { label: labelFor(logId), ...task },
  );
}

/** "Delete" (soft; History keeps a record). */
export function deleteTimeLogEntry(task: TaskRef, logId: string): void {
  const patch = deleteTimeLog<unknown>(requirePid(), serverTimestamp());
  commit(
    updateDoc(doc(db(), paths.timeLog(task.projectId, task.taskId, logId)), patch as DocumentData),
    { label: labelFor(logId), ...task },
  );
}
