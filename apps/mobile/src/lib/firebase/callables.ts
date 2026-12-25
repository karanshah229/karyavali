/**
 * Typed wrappers for the callable Cloud Functions (functions/src/handlers/people.ts).
 * Request and response shapes follow the deployed functions.
 */
import { httpsCallable } from '@react-native-firebase/functions';

import type {
  MoveTaskRequest,
  MoveTaskResult,
  NudgeRequest,
  NudgeResult,
  NudgeTasksRequest,
  NudgeTasksResult,
  PersonId,
  ProjectNudgeRequest,
  ProjectNudgeResult,
  PersonState,
  StartBulkJobRequest,
  StartBulkJobResult,
} from '@karyavali/shared';

import { functions } from './index';

/**
 * One matched number, as returned by `matchContacts` (only matches are returned).
 * TODO(shared): this mirrors `ContactMatch` in functions/src/people/service.ts; move it to
 * @karyavali/shared so both sides import one type.
 */
export type ContactMatch = {
  phone: string;
  phoneE164: string;
  personId: PersonId;
  state: PersonState;
  displayName: string | null;
  avatarUrl: string | null;
};

export type ProfileUpdate = {
  displayName?: string;
  avatarUrl?: string | null;
  theme?: 'system' | 'light' | 'dark';
  locale?: string;
};

/** Which of these numbers belong to people on Karyavali. At most MATCH_BATCH_MAX per call. */
export async function matchContacts(phones: string[]): Promise<ContactMatch[]> {
  const call = httpsCallable<{ phones: string[] }, { matches: ContactMatch[] }>(
    functions(),
    'matchContacts',
  );
  const res = await call({ phones });
  return res.data.matches;
}

/** personId for a number, creating a dormant person when needed (M2 assignment). */
export async function ensureDormantPerson(
  phone: string,
): Promise<{ personId: PersonId; state: PersonState }> {
  const call = httpsCallable<{ phone: string }, { personId: PersonId; state: PersonState }>(
    functions(),
    'ensureDormantPerson',
  );
  return (await call({ phone })).data;
}

/** Updates the caller's own profile; peoplePublic follows via onPersonWritten. */
export async function updateProfile(update: ProfileUpdate): Promise<void> {
  const call = httpsCallable<ProfileUpdate, { ok: true }>(functions(), 'updateProfile');
  await call(update);
}

/** Server cap of matchContacts (functions/src/config.ts MATCH_CONTACTS_MAX). */
export const MATCH_BATCH_MAX = 500;

/** M3 Move to project (12A.7): the `moveTask` callable. Throws the callable error. */
export async function callMoveTask(request: MoveTaskRequest): Promise<MoveTaskResult> {
  const call = httpsCallable<MoveTaskRequest, MoveTaskResult>(functions(), 'moveTask');
  return (await call(request)).data;
}

/** KD-39 Nudge (T3 ⋯): the `nudgeTask` callable. Throws the callable error. */
export async function callNudgeTask(request: NudgeRequest): Promise<NudgeResult> {
  const call = httpsCallable<NudgeRequest, NudgeResult>(functions(), 'nudgeTask');
  return (await call(request)).data;
}

/** KD-49 "Nudge everyone" (J3 ⋯): the `nudgeProject` callable. Throws the callable error. */
export async function callNudgeProject(request: ProjectNudgeRequest): Promise<ProjectNudgeResult> {
  const call = httpsCallable<ProjectNudgeRequest, ProjectNudgeResult>(functions(), 'nudgeProject');
  return (await call(request)).data;
}

/** KD-61 Nudge the selected tasks: the `nudgeTasks` callable, as long as it may take there. */
export async function callNudgeTasks(request: NudgeTasksRequest): Promise<NudgeTasksResult> {
  const call = httpsCallable<NudgeTasksRequest, NudgeTasksResult>(functions(), 'nudgeTasks', {
    timeout: 540_000,
  });
  return (await call(request)).data;
}

/** KD-62 Move the selected tasks: `startBulkJob` starts it; the server then goes on by itself. */
export async function callStartBulkJob(request: StartBulkJobRequest): Promise<StartBulkJobResult> {
  const call = httpsCallable<StartBulkJobRequest, StartBulkJobResult>(functions(), 'startBulkJob', {
    timeout: 300_000,
  });
  return (await call(request)).data;
}
