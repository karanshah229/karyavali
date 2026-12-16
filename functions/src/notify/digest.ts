/**
 * Daily summary (M3: I7; ux-spec 12A.15, E54, A64, A69). See
 * packages/shared/src/digest.ts for the contract.
 *
 * - `syncDigestNextAt` (onPrefsWrite): `people/{pid}.digestNextAt` = the next
 *   local summary time, or removed when the summary is off.
 * - `runDigest` (sendDigest, every 15 minutes): for each person whose time has
 *   come, count their open tasks due today or overdue and yesterday's unread
 *   Inbox rows; skip empty days; write the `daily_summary` row once per day
 *   (`digest_{date}`) and a quiet push; move `digestNextAt` to the next day.
 */
/* eslint-disable @typescript-eslint/no-deprecated -- FCM registration tokens, as in ./service.ts. */
import { logger } from 'firebase-functions';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { MulticastMessage } from 'firebase-admin/messaging';
import {
  COL,
  DIGEST_CHANNEL,
  digestDueCutoffMs,
  digestExcerpt,
  digestGroupKey,
  digestItemId,
  digestNextAt,
  digestPushText,
  planDigest,
  resolveDigest,
  resolveLocale,
  resolvePrefs,
  yesterdayRange,
  type DigestContent,
  type DigestTask,
  type PushData,
} from '@karyavali/shared';
import { countUnread, pushToPerson, type PushSender } from './service';

/** Keep people/{pid}.digestNextAt in step with prefs (and the zone). */
export async function syncDigestNextAt(
  db: Firestore,
  pid: string,
  prefs: Record<string, unknown> | null,
  nowMs = Date.now(),
): Promise<number | null> {
  const p = resolvePrefs(prefs);
  const next = digestNextAt(resolveDigest(p.digest), p.timeZone, nowMs);
  const ref = db.collection(COL.people).doc(pid);
  const person = await ref.get();
  if (!person.exists) return null;
  const cur = person.get('digestNextAt') as unknown;
  const curMs = cur instanceof Timestamp ? cur.toMillis() : null;
  if (curMs === next) return next;
  await ref.update({
    digestNextAt: next === null ? FieldValue.delete() : Timestamp.fromMillis(next),
  });
  return next;
}

/** The FCM message of a daily summary: quiet (iOS passive, Android low-importance channel). */
export function buildDigestMessage(
  inboxId: string,
  badge: number,
  tokens: string[],
  text: { title: string; body: string },
): MulticastMessage {
  const data: Omit<PushData, 'channelId'> & { channelId: string } = {
    inboxId,
    type: 'daily_summary',
    projectId: '',
    taskId: '',
    commentId: '',
    badge: String(badge),
    threadId: 'digest',
    channelId: DIGEST_CHANNEL,
  };
  return {
    tokens,
    notification: text,
    data,
    android: { priority: 'normal', notification: { channelId: DIGEST_CHANNEL, tag: 'digest' } },
    apns: {
      headers: { 'apns-collapse-id': 'digest', 'apns-priority': '5' },
      payload: { aps: { badge, threadId: 'digest', 'interruption-level': 'passive' } },
    },
    webpush: { headers: { Urgency: 'low' }, notification: { ...text, tag: 'digest' } },
  };
}

async function contentFor(
  db: Firestore,
  pid: string,
  timeZone: string,
  nowMs: number,
): Promise<DigestContent> {
  const tasks = await db
    .collectionGroup(COL.tasks)
    .where('responsibleIds', 'array-contains', pid)
    .where('archived', '==', false)
    .where('deletedAt', '==', null)
    .where('statusCategory', 'in', ['open', 'in_progress'])
    .where('dueAt', '<=', Timestamp.fromMillis(digestDueCutoffMs(nowMs, timeZone)))
    .limit(500)
    .get();
  const list: DigestTask[] = [];
  for (const d of tasks.docs) {
    if (d.get('kind') === 'mirror') continue;
    const due = d.get('dueAt') as unknown;
    if (!(due instanceof Timestamp)) continue;
    list.push({
      title: typeof d.get('title') === 'string' ? (d.get('title') as string) : '',
      dueAtMs: due.toMillis(),
      dueHasTime: d.get('dueHasTime') === true,
      dueDate: (d.get('dueDate') as string | null | undefined) ?? null,
    });
  }
  const { fromMs, toMs } = yesterdayRange(nowMs, timeZone);
  const unread = await db
    .collection(COL.people)
    .doc(pid)
    .collection(COL.inbox)
    .where('readAt', '==', null)
    .where('createdAt', '>=', Timestamp.fromMillis(fromMs))
    .where('createdAt', '<', Timestamp.fromMillis(toMs))
    .select('type')
    .get();
  const updates = unread.docs.filter((d) => d.get('type') !== 'daily_summary').length;
  return planDigest({ tasks: list, unreadYesterday: updates, nowMs, timeZone });
}

/** One person's summary. Returns the Inbox row id, or null when skipped. */
export async function sendDigestTo(
  db: Firestore,
  pid: string,
  nowMs: number,
  sender?: PushSender,
): Promise<string | null> {
  const [person, prefsSnap] = await db.getAll(
    db.collection(COL.people).doc(pid),
    db.collection(COL.people).doc(pid).collection(COL.prefs).doc('main'),
  );
  if (!person?.exists) return null;
  const prefs = resolvePrefs(prefsSnap?.exists ? prefsSnap.data() : null);
  const digest = resolveDigest(prefs.digest);
  if (!digest.enabled) return null;
  const content = await contentFor(db, pid, prefs.timeZone, nowMs);
  if (content.empty) return null;
  // D16: the excerpt and the push are written in the recipient's language.
  const locale = resolveLocale(person.get('locale'));
  const id = digestItemId(content.dateKey);
  const ref = db.collection(COL.people).doc(pid).collection(COL.inbox).doc(id);
  const meta = {
    dueToday: content.dueToday,
    overdue: content.overdue,
    updates: content.updates,
    overdueTitles: content.overdueTitles,
    todayTitles: content.todayTitles,
    dateKey: content.dateKey,
    digestTime: digest.time,
  };
  const created = await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return false;
    const now = FieldValue.serverTimestamp();
    tx.create(ref, {
      type: 'daily_summary',
      types: ['daily_summary'],
      count: 1,
      mergeable: false,
      projectId: null,
      taskId: null,
      commentId: null,
      actorIds: [],
      excerpt: digestExcerpt(content, locale),
      groupKey: digestGroupKey(content.dateKey),
      meta,
      last: { type: 'daily_summary', actorId: null, meta },
      createdAt: now,
      firstAt: now,
      readAt: null,
      eventIds: [id],
    });
    return true;
  });
  if (!created) return null;
  if (person.get('state') === 'active') {
    const badge = await countUnread(db, pid);
    await pushToPerson(
      db,
      pid,
      (tokens) => buildDigestMessage(id, badge, tokens, digestPushText(content, locale)),
      sender,
    ).catch((err: unknown) => {
      logger.error('digest push failed', { pid, error: String(err) });
    });
  }
  return id;
}

/** Scheduled run: everyone whose summary time has come. */
export async function runDigest(
  db: Firestore,
  nowMs: number,
  sender?: PushSender,
): Promise<{ due: number; sent: number }> {
  const snap = await db
    .collection(COL.people)
    .where('digestNextAt', '<=', Timestamp.fromMillis(nowMs))
    .limit(500)
    .get();
  let sent = 0;
  for (const p of snap.docs) {
    try {
      if (await sendDigestTo(db, p.id, nowMs, sender)) sent++;
    } catch (err) {
      logger.error('digest failed', { pid: p.id, error: String(err) });
    }
    const prefs = await p.ref.collection(COL.prefs).doc('main').get();
    await syncDigestNextAt(db, p.id, prefs.exists ? (prefs.data() ?? null) : null, nowMs + 60_000);
  }
  return { due: snap.size, sent };
}
