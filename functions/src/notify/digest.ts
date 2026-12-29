/**
 * Daily summary (M3: I7; ux-spec 12A.15, E54, A64, A69). See
 * packages/shared/src/digest.ts for the contract.
 *
 * - `syncDigestNextAt` (onPrefsWrite, and at sign-up from onPersonWritten):
 *   `people/{pid}.digestNextAt` = the next local summary time, or removed when
 *   the summary is off (on unless turned off, KD-42).
 * - `runDigest` (sendDigest, every 15 minutes): for each person whose time has
 *   come, count their open tasks due today or overdue, the tasks that wait for
 *   their approval (KD-91) and yesterday's unread Inbox rows; skip empty days; write the `daily_summary` row once per day
 *   (`digest_{date}`) and a quiet push; move `digestNextAt` to the next day.
 */
/* eslint-disable @typescript-eslint/no-deprecated -- FCM registration tokens, as in ./service.ts. */
import { logger } from 'firebase-functions';
import {
  FieldValue,
  Timestamp,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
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
  isMyTask,
  isTaskComplete,
  planDigest,
  resolveDigest,
  resolveLocale,
  resolvePrefs,
  yesterdayRange,
  type DigestContent,
  type DigestTask,
  type PushData,
} from '@karyavali/shared';
import { approvalOf, completionOf, waitingForOf, waitsForApproval } from '../approval/plan';
import { countUnread, pushToPerson, type PushSender } from './service';

/** The next summary (ms) for this person and their stored prefs; null when off or not active. */
function nextFor(
  person: DocumentSnapshot,
  prefs: Record<string, unknown> | null,
  nowMs: number,
): number | null {
  if (person.get('state') !== 'active') return null;
  const p = resolvePrefs(prefs);
  return digestNextAt(resolveDigest(p.digest), p.timeZone, nowMs);
}

function storedMs(person: DocumentSnapshot): number | null {
  const cur = person.get('digestNextAt') as unknown;
  return cur instanceof Timestamp ? cur.toMillis() : null;
}

const asField = (next: number | null) =>
  next === null ? FieldValue.delete() : Timestamp.fromMillis(next);

/**
 * Keep people/{pid}.digestNextAt in step with prefs (and the zone). KD-42: the
 * summary is on unless prefs say `enabled: false`, so missing prefs schedule
 * it too; only active people are scheduled (a dormant person has no prefs and
 * never asked for one).
 */
export async function syncDigestNextAt(
  db: Firestore,
  pid: string,
  prefs: Record<string, unknown> | null,
  nowMs = Date.now(),
): Promise<number | null> {
  const ref = db.collection(COL.people).doc(pid);
  const person = await ref.get();
  if (!person.exists) return null;
  const next = nextFor(person, prefs, nowMs);
  if (storedMs(person) === next) return next;
  await ref.update({ digestNextAt: asField(next) });
  return next;
}

/**
 * KD-42 sign-up: schedule the first summary from the stored prefs, read in the
 * same transaction so a time zone the app stores meanwhile is not overwritten.
 */
export async function scheduleDigest(
  db: Firestore,
  pid: string,
  nowMs = Date.now(),
): Promise<number | null> {
  const ref = db.collection(COL.people).doc(pid);
  const prefsRef = ref.collection(COL.prefs).doc('main');
  return db.runTransaction(async (tx) => {
    const [person, prefs] = await tx.getAll(ref, prefsRef);
    if (!person?.exists) return null;
    const next = nextFor(person, prefs?.exists ? (prefs.data() ?? null) : null, nowMs);
    if (storedMs(person) !== next) tx.update(ref, { digestNextAt: asField(next) });
    return next;
  });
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
  const mine = db
    .collectionGroup(COL.tasks)
    .where('responsibleIds', 'array-contains', pid)
    .where('archived', '==', false)
    .where('deletedAt', '==', null)
    .where('statusCategory', 'in', ['open', 'in_progress'])
    .where('dueAt', '<=', Timestamp.fromMillis(digestDueCutoffMs(nowMs, timeZone)))
    .limit(500);
  // KD-91: one query for all projects, however many they approve in.
  const [tasks, asked] = await Promise.all([
    mine.get(),
    db.collectionGroup(COL.tasks).where('waitingFor', '==', pid).limit(500).get(),
  ]);
  const list: DigestTask[] = [];
  // KD-94: a finished task that waits for its approver is nothing left to do. Only projects of
  // tasks with someone's part done, or that wait for this person, are read.
  const finished = tasks.docs.filter((d) =>
    isTaskComplete(completionOf(d.data()), (d.get('assigneeIds') ?? []) as string[]),
  );
  const projectOf = (d: DocumentSnapshot) => d.ref.parent.parent?.id ?? '';
  const projectIds = [...new Set([...finished, ...asked.docs].map(projectOf))].filter(Boolean);
  const projects = new Map(
    projectIds.length
      ? (await db.getAll(...projectIds.map((id) => db.collection(COL.projects).doc(id)))).map(
          (p) => [p.id, p.data()] as const,
        )
      : [],
  );
  for (const d of tasks.docs) {
    if (d.get('kind') === 'mirror') continue;
    // KD-99: like My Tasks, not what I created elsewhere without assigning anyone. A subtask that is
    // due counts here, although My Tasks shows it inside its parent.
    const assigneeIds = (d.get('assigneeIds') ?? []) as string[];
    if (!isMyTask({ projectId: projectOf(d), assigneeIds }, pid)) continue;
    if (waitsForApproval(d.data(), approvalOf(projects.get(projectOf(d))))) continue;
    const due = d.get('dueAt') as unknown;
    if (!(due instanceof Timestamp)) continue;
    list.push({
      title: typeof d.get('title') === 'string' ? (d.get('title') as string) : '',
      dueAtMs: due.toMillis(),
      dueHasTime: d.get('dueHasTime') === true,
      dueDate: (d.get('dueDate') as string | null | undefined) ?? null,
    });
  }
  // Like My Tasks: nothing of an archived project. Due first; what has no due date last.
  const dueMs = (d: DocumentSnapshot) => {
    const due = d.get('dueAt') as unknown;
    return due instanceof Timestamp ? due.toMillis() : Number.MAX_SAFE_INTEGER;
  };
  const approvals = asked.docs
    .filter((d) => {
      const project = projects.get(projectOf(d));
      return (
        !!project &&
        project.archived !== true &&
        waitingForOf(d.data(), approvalOf(project)) === pid
      );
    })
    .sort((a, b) => dueMs(a) - dueMs(b))
    .map((d) => (typeof d.get('title') === 'string' ? (d.get('title') as string) : ''));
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
  return planDigest({ tasks: list, approvals, unreadYesterday: updates, nowMs, timeZone });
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
    ...(content.approvals ? { approvals: content.approvals } : {}),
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
