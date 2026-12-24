import { collection, doc, query, where } from '@react-native-firebase/firestore';
import * as React from 'react';

import {
  COL,
  nudgedToday,
  paths,
  type NudgeRequest,
  type NudgeResult,
  type NudgeState,
  type ProjectNudgeRequest,
  type ProjectNudgeResult,
  type ProjectNudgeState,
} from '@karyavali/shared';

import { callableErrorCode, isNetworkError } from '@/data/member-ops';
import { useLiveDoc, useLiveQuery } from '@/data/subscribe';
import { db } from '@/lib/firebase';
import { callNudgeProject, callNudgeTask } from '@/lib/firebase/callables';

/**
 * KD-39 Nudge. The creator's last nudge of a task (people/{me}/nudges/{taskId}, written by the
 * `nudgeTask` callable) and the call itself. The server enforces once per task per day; the app
 * reads the state only to dim the ⋯ item until the next day.
 */
export function useNudgeState(
  viewerId: string | null,
  taskId: string | null,
): Pick<NudgeState, 'dayKey' | 'timeZone'> | null {
  const key = viewerId && taskId ? `nudge:${viewerId}:${taskId}` : null;
  const state = useLiveDoc(
    key,
    () => doc(db(), paths.nudge(viewerId as string, taskId as string)),
    (d) => (d.data() ?? null) as NudgeState | null,
    { retry: false },
  );
  return state.data ?? null;
}

export type NudgeOutcome =
  { ok: true; result: NudgeResult } | { ok: false; code: string; network: boolean };

/** Calls `nudgeTask`; never throws (the code is NUDGE_ERROR_CODES or a callable status). */
export async function sendNudge(
  request: NudgeRequest,
  call: typeof callNudgeTask = callNudgeTask,
): Promise<NudgeOutcome> {
  try {
    return { ok: true, result: await call(request) };
  } catch (error) {
    return { ok: false, code: callableErrorCode(error), network: isNetworkError(error) };
  }
}

// ---------- KD-49 Nudge everyone ----------

/** My last "Nudge everyone" of a project (people/{me}/projectNudges/{projectId}). */
export function useProjectNudgeState(
  viewerId: string | null,
  projectId: string | null,
): Pick<ProjectNudgeState, 'dayKey' | 'timeZone'> | null {
  const key = viewerId && projectId ? `projectNudge:${viewerId}:${projectId}` : null;
  const state = useLiveDoc(
    key,
    () => doc(db(), paths.projectNudge(viewerId as string, projectId as string)),
    (d) => (d.data() ?? null) as ProjectNudgeState | null,
    { retry: false },
  );
  return state.data ?? null;
}

/** Tasks of the project I already nudged today (one by one or with "Nudge everyone"). */
export function useNudgedTodayTaskIds(
  viewerId: string | null,
  projectId: string | null,
  nowMs: number,
): ReadonlySet<string> {
  const state = useLiveQuery(
    viewerId && projectId ? `nudges:${viewerId}:${projectId}` : null,
    () =>
      query(
        collection(db(), `${COL.people}/${viewerId as string}/${COL.nudges}`),
        where('projectId', '==', projectId as string),
      ),
    (d) => ({ id: d.id, ...(d.data() as NudgeState) }),
  );
  return React.useMemo(
    () => new Set(state.data.filter((s) => nudgedToday(s, nowMs)).map((s) => s.id)),
    [state.data, nowMs],
  );
}

export type ProjectNudgeOutcome =
  { ok: true; result: ProjectNudgeResult } | { ok: false; code: string; network: boolean };

/** Calls `nudgeProject`; never throws (the code is PROJECT_NUDGE_ERROR_CODES or a status). */
export async function sendProjectNudge(
  request: ProjectNudgeRequest,
  call: typeof callNudgeProject = callNudgeProject,
): Promise<ProjectNudgeOutcome> {
  try {
    return { ok: true, result: await call(request) };
  } catch (error) {
    return { ok: false, code: callableErrorCode(error), network: isNetworkError(error) };
  }
}
