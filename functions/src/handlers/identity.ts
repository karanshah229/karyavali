import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import {
  beforeUserCreated as beforeUserCreatedTrigger,
  HttpsError,
} from 'firebase-functions/v2/identity';
import { FieldValue } from 'firebase-admin/firestore';
import { COL, normalizePhone, resolveLocale, type Person } from '@karyavali/shared';
import { PHONE_HMAC_SECRET, phoneHmacSecret } from '../config';
import { db } from '../lib/admin';
import { phoneKey } from '../lib/phoneKey';
import { sameProjection, toPublicFields, type PublicFields } from '../people/projection';
import { claimPerson } from '../people/service';
import { ensurePersonalProject } from '../projects/service';
import { writeAuditEvents } from '../audit/service';
import { activatePendingMemberships, assignedLiveTasks } from '../collab/service';
import { notifyJoined } from '../notify/triggers';
import { scheduleDigest } from '../notify/digest';
import { valuesEqual } from '../lib/equality';

/**
 * Blocking sign-up hook: activate the dormant person for this number (or
 * create one) and put `pid` in the token. Phone sign-in is the only
 * supported provider, so accounts without a number are rejected.
 */
export const beforeUserCreated = beforeUserCreatedTrigger(
  { secrets: [PHONE_HMAC_SECRET] },
  async (event) => {
    const user = event.data;
    if (!user) throw new HttpsError('invalid-argument', 'Missing user');
    const e164 = user.phoneNumber ? normalizePhone(user.phoneNumber) : null;
    if (!e164) throw new HttpsError('invalid-argument', 'Sign in with a phone number');
    const { personId, plan } = await claimPerson(db(), {
      uid: user.uid,
      phoneE164: e164,
      phoneKey: phoneKey(e164, phoneHmacSecret()),
      displayName: user.displayName ?? null,
    });
    logger.info('sign-up claim', { uid: user.uid, personId, action: plan.action });
    return { customClaims: { pid: personId } };
  },
);

/**
 * Keep peoplePublic/{id} in step with people/{id}, and create the Personal
 * project the first time a person becomes active.
 */
export const onPersonWritten = onDocumentWritten('people/{personId}', async (event) => {
  const personId = event.params.personId;
  const before = event.data?.before.data() as Person<unknown> | undefined;
  const after = event.data?.after.data() as Person<unknown> | undefined;
  const publicRef = db().collection(COL.peoplePublic).doc(personId);

  if (!after) {
    await publicRef.delete();
    return;
  }
  // The unread Inbox counter (M2b) changes often and affects nothing here.
  if (before && onlyCounterChanged(before, after)) return;
  const next = toPublicFields(after);
  const existing = (await publicRef.get()).data() as Partial<PublicFields> | undefined;
  if (!sameProjection(existing, next))
    await publicRef.set({ ...next, updatedAt: FieldValue.serverTimestamp() });

  if (after.state === 'active' && before?.state !== 'active') {
    const created = await ensurePersonalProject(
      db(),
      personId,
      resolveLocale((after as { locale?: unknown }).locale),
    );
    if (created) logger.info('personal project created', { personId });
    // KD-42: the daily summary is on by default, so schedule the first one now
    // (onPrefsWrite moves it once the app stores the phone's time zone).
    await scheduleDigest(db(), personId).catch((err: unknown) => {
      logger.error('digest schedule failed', { personId, error: String(err) });
    });
  }
  // A dormant person signed up (M2): pending memberships become active
  // (onMemberWrite writes "joined"), and tasks assigned to them say so.
  if (before?.state === 'dormant' && after.state === 'active') {
    const activated = await activatePendingMemberships(db(), personId);
    const tasks = await assignedLiveTasks(db(), personId);
    for (const t of tasks)
      await writeAuditEvents(
        db(),
        t.projectId,
        t.taskId,
        `${event.id}_joined`,
        { actorId: personId, actorKind: 'system' },
        [{ type: 'person_joined', field: null, old: null, new: personId, meta: { personId } }],
      );
    // M2b: tell the people who assigned or added them (their own Inbox backlog stays unread,
    // with no catch-up pushes).
    const told = await notifyJoined(db(), { eventId: event.id, personId }).catch((err: unknown) => {
      logger.error('joined notifications failed', { personId, error: String(err) });
      return 0;
    });
    logger.info('dormant person joined', { personId, activated, tasks: tasks.length, told });
  }
});

function onlyCounterChanged(before: object, after: object): boolean {
  // M4: the daily export count is bookkeeping too.
  const b = {
    ...(before as Record<string, unknown>),
    inboxUnread: null,
    digestNextAt: null,
    exportCount: null,
  };
  const a = {
    ...(after as Record<string, unknown>),
    inboxUnread: null,
    digestNextAt: null,
    exportCount: null,
  };
  return valuesEqual(a, b);
}
