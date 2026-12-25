import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  COL,
  normalizePhone,
  REASSIGN_SCOPES,
  REMINDER_INTERVAL_MINUTES,
  type NudgeRequest,
  type NudgeResult,
  type NudgeTasksRequest,
  type NudgeTasksResult,
  type ProjectNudgeRequest,
  type ProjectNudgeResult,
  type ReassignScope,
} from '@karyavali/shared';
import { PHONE_HMAC_SECRET, phoneHmacSecret, REGION } from '../config';
import { db } from '../lib/admin';
import { retried } from '../lib/events';
import { phoneKey } from '../lib/phoneKey';
import { sweepBulkChanges } from '../notify/bulk';
import { syncUnread } from '../notify/service';
import { runDueReminders } from '../notify/reminders';
import { NudgeError, nudgeTask as runNudge } from '../notify/nudge';
import {
  nudgeProject as runNudgeProject,
  nudgeTasks as runNudgeTasks,
  ProjectNudgeError,
} from '../notify/nudge-tasks';
import { reassignPerson as reassign, ReassignError } from '../people/reassign';
import { requirePid } from './people';

/** Keep people/{pid}.inboxUnread = unread Inbox rows (tab badge, iOS app badge). */
export const onInboxWrite = onDocumentWritten(
  { document: `${COL.people}/{personId}/inbox/{itemId}`, retry: true },
  retried('onInboxWrite', async (event) => {
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data() ?? null;
    const wasUnread = !!before && before.readAt == null;
    const isUnread = !!after && after.readAt == null;
    if (wasUnread === isUnread && before && after) return;
    await syncUnread(db(), event.params.personId);
  }),
);

/**
 * Every 15 minutes: due-date reminders (per-person lead time and zone; idempotent), and bulk
 * changes that stopped arriving half way (KD-48).
 */
export const sendDueReminders = onSchedule(
  {
    schedule: `every ${REMINDER_INTERVAL_MINUTES} minutes`,
    region: REGION,
    timeZone: 'UTC',
    retryCount: 0,
  },
  async () => {
    const r = await runDueReminders(db(), Date.now());
    if (r.sent) logger.info('due reminders sent', r);
    const bulk = await sweepBulkChanges(db(), Date.now());
    if (bulk.sent || bulk.deleted) logger.info('bulk changes swept', bulk);
  },
);

/**
 * A contact's number changed (F9, P8): move the caller's tasks (and the
 * memberships they added) from the old person to the person for the new
 * number, or keep them; a dormant record the caller created takes the new
 * number itself.
 */
export const reassignPerson = onCall({ secrets: [PHONE_HMAC_SECRET] }, async (request) => {
  const pid = requirePid(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  const fromPersonId = data.fromPersonId;
  if (
    typeof fromPersonId !== 'string' ||
    !fromPersonId ||
    fromPersonId.length > 128 ||
    fromPersonId.includes('/')
  )
    throw new HttpsError('invalid-argument', 'fromPersonId is required');
  const scope = data.scope as ReassignScope;
  if (!REASSIGN_SCOPES.includes(scope))
    throw new HttpsError('invalid-argument', 'scope must be all_mine or keep_history');
  const e164 = typeof data.toPhoneE164 === 'string' ? normalizePhone(data.toPhoneE164) : null;
  if (!e164) throw new HttpsError('invalid-argument', 'toPhoneE164 must be a phone number');
  if (fromPersonId === pid) throw new HttpsError('invalid-argument', 'Use your own profile');
  try {
    return await reassign(db(), {
      callerId: pid,
      fromPersonId,
      toPhoneE164: e164,
      toPhoneKey: phoneKey(e164, phoneHmacSecret()),
      scope,
    });
  } catch (err) {
    if (err instanceof ReassignError)
      throw new HttpsError(
        err.code === 'not_found' ? 'not-found' : 'failed-precondition',
        err.message,
        {
          code: err.code,
        },
      );
    throw err;
  }
});

function idArg(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v || v.length > 200 || v.includes('/'))
    throw new HttpsError('invalid-argument', `${name} is required`);
  return v;
}

/**
 * KD-39 Nudge (T3 ⋯ "Nudge"). Request: NudgeRequest; result: NudgeResult. Errors carry
 * `details.code` from NUDGE_ERROR_CODES: `not-found` (not_found), `permission-denied`
 * (cannot_nudge: only people who can change the task's Status nudge), `resource-exhausted` (already_nudged:
 * once per task per day per person who nudges),
 * `failed-precondition` for the rest.
 */
export const nudgeTask = onCall(async (request): Promise<NudgeResult> => {
  const pid = requirePid(request);
  const data = (request.data ?? {}) as Partial<Record<keyof NudgeRequest, unknown>>;
  const projectId = idArg(data.projectId, 'projectId');
  const taskId = idArg(data.taskId, 'taskId');
  try {
    return await runNudge(db(), { callerId: pid, projectId, taskId });
  } catch (err) {
    if (err instanceof NudgeError)
      throw new HttpsError(
        err.code === 'not_found'
          ? 'not-found'
          : err.code === 'cannot_nudge'
            ? 'permission-denied'
            : err.code === 'already_nudged'
              ? 'resource-exhausted'
              : 'failed-precondition',
        err.message,
        { code: err.code },
      );
    throw err;
  }
});

/**
 * KD-49 "Nudge everyone" (J3 ⋯). Request: ProjectNudgeRequest; result: ProjectNudgeResult. Errors
 * carry `details.code` from PROJECT_NUDGE_ERROR_CODES: `not-found` (not_found), `permission-denied`
 * (cannot_nudge: Owners and Members only), `resource-exhausted` (already_nudged: once per project
 * per day per person who nudges), `failed-precondition` for the rest.
 */
export const nudgeProject = onCall(async (request): Promise<ProjectNudgeResult> => {
  const pid = requirePid(request);
  const data = (request.data ?? {}) as Partial<Record<keyof ProjectNudgeRequest, unknown>>;
  const projectId = idArg(data.projectId, 'projectId');
  // Someone who names tasks doesn't mean everyone: that is `nudgeTasks` (KD-61).
  if ('taskIds' in data) throw new HttpsError('invalid-argument', 'Use nudgeTasks for some tasks');
  try {
    return await runNudgeProject(db(), { callerId: pid, projectId });
  } catch (err) {
    if (err instanceof ProjectNudgeError)
      throw new HttpsError(
        err.code === 'not_found'
          ? 'not-found'
          : err.code === 'cannot_nudge'
            ? 'permission-denied'
            : err.code === 'already_nudged'
              ? 'resource-exhausted'
              : 'failed-precondition',
        err.message,
        { code: err.code },
      );
    throw err;
  }
});

/**
 * KD-61 Nudge the selected tasks, of any number of projects and without a limit. Request:
 * NudgeTasksRequest; result: NudgeTasksResult. Tasks that don't qualify are left out, so with
 * nothing to nudge the result is empty, not an error.
 */
export const nudgeTasks = onCall(
  { timeoutSeconds: 540, memory: '512MiB' },
  async (request): Promise<NudgeTasksResult> => {
    const pid = requirePid(request);
    const { tasks } = (request.data ?? {}) as Partial<Record<keyof NudgeTasksRequest, unknown>>;
    if (!Array.isArray(tasks) || tasks.length === 0)
      throw new HttpsError('invalid-argument', 'tasks is required');
    return runNudgeTasks(db(), {
      callerId: pid,
      tasks: tasks.map((t: Partial<Record<keyof NudgeRequest, unknown>> | null) => ({
        projectId: idArg(t?.projectId, 'projectId'),
        taskId: idArg(t?.taskId, 'taskId'),
      })),
    });
  },
);
