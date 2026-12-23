import { doc } from '@react-native-firebase/firestore';

import { paths, type NudgeRequest, type NudgeResult, type NudgeState } from '@karyavali/shared';

import { callableErrorCode, isNetworkError } from '@/data/member-ops';
import { useLiveDoc } from '@/data/subscribe';
import { db } from '@/lib/firebase';
import { callNudgeTask } from '@/lib/firebase/callables';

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
