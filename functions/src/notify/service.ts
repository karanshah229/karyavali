/**
 * Firestore and FCM I/O for M2b notifications: Inbox rows (merged per task
 * and day), the unread counter, pushes per the recipient's P7 switches, and
 * cleanup of tokens FCM rejects. Decisions live in ./plan.ts.
 */
/* eslint-disable @typescript-eslint/no-deprecated --
 * React Native Firebase issues FCM registration tokens (decisions-log
 * 2026-12-05), which firebase-admin 14 still sends to but marks deprecated in
 * favour of Firebase installation ids. Move to `fids` when the app can supply them.
 */
import { logger } from 'firebase-functions';
import { FieldValue, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type MulticastMessage } from 'firebase-admin/messaging';
import {
  COL,
  INBOX_PUSH_CATEGORY,
  inboxGroupKey,
  isMergeableInboxType,
  pushCollapseId,
  resolveLocale,
  resolvePrefs,
  type Locale,
  type PushData,
} from '@karyavali/shared';
import { adminApp } from '../lib/admin';
import { untilSettled } from '../lib/events';
import { isEmulator } from '../config';
import {
  formatDueText,
  formatTime,
  mergeRow,
  pushText,
  someoneText,
  type NotifyEvent,
} from './plan';

const peopleCol = (db: Firestore) => db.collection(COL.people);
const inboxCol = (db: Firestore, pid: string) => peopleCol(db).doc(pid).collection(COL.inbox);

/** Firestore-safe doc id from a trigger event id or any key. */
export function safeId(key: string): string {
  return key.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300);
}

export interface PushResult {
  token: string;
  ok: boolean;
  errorCode?: string;
}

/** Sends one message to some tokens. Swapped in tests; the emulator logs instead of calling FCM. */
export type PushSender = (message: MulticastMessage) => Promise<PushResult[]>;

/** FCM error codes that mean the token is dead: its device doc is deleted. */
export const DEAD_TOKEN_CODES = [
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
];

const fcmSender: PushSender = async (message) => {
  const res = await getMessaging(adminApp()).sendEachForMulticast(message);
  return res.responses.map((r, i) => ({
    token: message.tokens[i] as string,
    ok: r.success,
    errorCode: r.error?.code,
  }));
};

/**
 * Emulator stand-in for FCM: records each push in `_pushLog` (server-only,
 * rules deny clients) so integration tests can check what would be sent.
 * Tokens starting with "dead-" fail as unregistered.
 */
function emulatorSender(db: Firestore): PushSender {
  return async (message) => {
    await db.collection('_pushLog').add({ ...message, at: FieldValue.serverTimestamp() });
    return message.tokens.map((token) =>
      token.startsWith('dead-')
        ? { token, ok: false, errorCode: 'messaging/registration-token-not-registered' }
        : { token, ok: true },
    );
  };
}

export function defaultSender(db: Firestore): PushSender {
  return isEmulator() ? emulatorSender(db) : fcmSender;
}

/** Public names (profile name, else masked number) for push texts and excerpts. */
export async function publicNames(
  db: Firestore,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const snaps = await db.getAll(...unique.map((id) => db.collection(COL.peoplePublic).doc(id)));
  for (const s of snaps) {
    const name = s.get('displayName') as unknown;
    const masked = s.get('phoneMasked') as unknown;
    out.set(
      s.id,
      typeof name === 'string' && name ? name : typeof masked === 'string' ? masked : 'Someone',
    );
  }
  return out;
}

interface Recipient {
  exists: boolean;
  active: boolean;
  prefs: ReturnType<typeof resolvePrefs>;
  /** people.locale (D16); English when missing or unknown. */
  locale: Locale;
}

async function loadRecipient(db: Firestore, pid: string): Promise<Recipient> {
  const [person, prefs] = await db.getAll(
    peopleCol(db).doc(pid),
    peopleCol(db).doc(pid).collection(COL.prefs).doc('main'),
  );
  return {
    exists: !!person?.exists,
    active: person?.get('state') === 'active',
    prefs: resolvePrefs(prefs?.exists ? prefs.data() : null),
    locale: resolveLocale(person?.exists ? person.get('locale') : null),
  };
}

/**
 * Write the event into the recipient's Inbox. Mergeable types join an unread
 * row with the same groupKey; others get their own row. Idempotent per
 * (recipient, eventKey): returns null when it was already delivered.
 */
export async function upsertInboxRow(
  db: Firestore,
  e: NotifyEvent,
  eventKey: string,
  timeZone: string,
  nowMs: number,
): Promise<string | null> {
  const col = inboxCol(db, e.recipientId);
  const ownRef = col.doc(safeId(eventKey));
  const groupKey = inboxGroupKey(e, nowMs, timeZone);
  const mergeable = isMergeableInboxType(e.type);
  return db.runTransaction(async (tx) => {
    const own = await tx.get(ownRef);
    if (own.exists) return null;
    if (mergeable) {
      const open = await tx.get(
        col
          .where('groupKey', '==', groupKey)
          .where('readAt', '==', null)
          .where('mergeable', '==', true)
          .limit(1),
      );
      const row = open.docs[0];
      // The same event again, after its row was read: that person knows.
      const told = await tx.get(col.where('eventIds', 'array-contains', eventKey).limit(1));
      if (!told.empty) return null;
      if (row) {
        tx.update(row.ref, {
          ...mergeRow(row.data(), e, eventKey),
          createdAt: FieldValue.serverTimestamp(),
        });
        return row.id;
      }
    }
    const now = FieldValue.serverTimestamp();
    tx.create(ownRef, {
      type: e.type,
      types: [e.type],
      count: 1,
      mergeable,
      projectId: e.projectId,
      taskId: e.taskId,
      commentId: e.commentId ?? null,
      actorIds: e.actorId ? [e.actorId] : [],
      excerpt: e.excerpt ?? null,
      groupKey,
      meta: e.meta,
      last: { type: e.type, actorId: e.actorId, meta: e.meta },
      createdAt: now,
      firstAt: now,
      readAt: null,
      eventIds: [eventKey],
    });
    return ownRef.id;
  });
}

/** Unread Inbox rows of a person. */
export async function countUnread(db: Firestore, pid: string): Promise<number> {
  const snap = await inboxCol(db, pid).where('readAt', '==', null).count().get();
  return snap.data().count;
}

/** Recount `people/{pid}.inboxUnread` (onInboxWrite). Returns the count, or null if no person. */
export async function syncUnread(db: Firestore, pid: string): Promise<number | null> {
  const personRef = peopleCol(db).doc(pid);
  let count: number | null = null;
  // No transaction: hundreds of rows at once would wait for each other on the person.
  await untilSettled(async () => {
    const [person, unread] = await Promise.all([personRef.get(), countUnread(db, pid)]);
    count = person.exists ? unread : null;
    if (!person.exists || person.get('inboxUnread') === unread) return false;
    await personRef.update({ inboxUnread: unread });
    return true;
  });
  return count;
}

export async function deviceTokens(
  db: Firestore,
  pid: string,
): Promise<Map<string, DocumentReference[]>> {
  const snap = await peopleCol(db).doc(pid).collection(COL.devices).get();
  const out = new Map<string, DocumentReference[]>();
  for (const d of snap.docs) {
    const token = d.get('token') as unknown;
    if (typeof token === 'string' && token) out.set(token, [...(out.get(token) ?? []), d.ref]);
  }
  return out;
}

export interface PushContext {
  names: Map<string, string>;
}

/** The FCM message for an Inbox row (E35, E38, 12.16). */
export function buildPushMessage(
  e: NotifyEvent,
  inboxId: string,
  badge: number,
  tokens: string[],
  text: { title: string; body: string },
): MulticastMessage {
  const category = INBOX_PUSH_CATEGORY[e.type] ?? 'assignments';
  const collapse = pushCollapseId(e.type, e.taskId);
  const thread = e.taskId ?? e.projectId ?? '';
  const data: PushData = {
    inboxId,
    type: e.type,
    projectId: e.projectId ?? '',
    taskId: e.taskId ?? '',
    commentId: e.commentId ?? '',
    badge: String(badge),
    threadId: thread,
    channelId: category,
  };
  return {
    tokens,
    notification: text,
    data: data as unknown as Record<string, string>,
    android: {
      priority: 'high',
      ...(collapse ? { collapseKey: collapse } : {}),
      notification: { channelId: category, ...(collapse ? { tag: collapse } : {}) },
    },
    apns: {
      headers: collapse ? { 'apns-collapse-id': collapse } : {},
      payload: { aps: { badge, sound: 'default', threadId: thread } },
    },
    // Browsers: shown by apps/mobile/public/sw.js; the tag replaces an older one like `collapse`.
    webpush: {
      headers: { Urgency: 'high', TTL: '86400' },
      ...(collapse ? { notification: { ...text, tag: collapse } } : {}),
    },
  };
}

export interface DeliverOptions {
  /** Idempotency key base: the trigger event id (or a deterministic key). */
  eventKey: string;
  nowMs?: number;
  sender?: PushSender;
}

export interface Delivered {
  recipientId: string;
  inboxId: string | null;
  pushed: number;
  /** Why this one was not delivered. The same eventKey again delivers what is missing. */
  error?: unknown;
}

/** Throw if one was not delivered, so that the event comes again. */
export function throwIfUndelivered(list: readonly Delivered[]): void {
  const failed = list.find((d) => d.error !== undefined);
  if (failed) throw failed.error;
}

/**
 * Deliver events: Inbox always (dormant people too), push only when the type
 * is pushable, the recipient's P7 switch is on, they are active and have
 * devices. Dead tokens are removed. One event per recipient is expected
 * (planners dedup); the eventKey is suffixed per recipient type for safety.
 */
export async function deliver(
  db: Firestore,
  events: readonly NotifyEvent[],
  opts: DeliverOptions,
): Promise<Delivered[]> {
  if (events.length === 0) return [];
  const nowMs = opts.nowMs ?? Date.now();
  const sender = opts.sender ?? defaultSender(db);
  const names = await publicNames(
    db,
    events.flatMap((e) => [
      e.actorId ?? '',
      e.type === 'approver_changed' ? (e.meta.personId ?? '') : '',
    ]),
  );
  const out: Delivered[] = [];
  for (const e of events) {
    try {
      out.push(await deliverOne(db, e, opts.eventKey, nowMs, sender, names));
    } catch (err) {
      logger.error('notification delivery failed', {
        recipientId: e.recipientId,
        type: e.type,
        error: String(err),
      });
      out.push({ recipientId: e.recipientId, inboxId: null, pushed: 0, error: err });
    }
  }
  return out;
}

async function deliverOne(
  db: Firestore,
  e: NotifyEvent,
  eventKey: string,
  nowMs: number,
  sender: PushSender,
  names: Map<string, string>,
): Promise<Delivered> {
  const r = await loadRecipient(db, e.recipientId);
  if (!r.exists) return { recipientId: e.recipientId, inboxId: null, pushed: 0 };
  const inboxId = await upsertInboxRow(db, e, eventKey, r.prefs.timeZone, nowMs);
  if (!inboxId) return { recipientId: e.recipientId, inboxId: null, pushed: 0 };
  const category = INBOX_PUSH_CATEGORY[e.type];
  if (!category || !r.active || !r.prefs.push[category])
    return { recipientId: e.recipientId, inboxId, pushed: 0 };
  const tokens = await deviceTokens(db, e.recipientId);
  if (tokens.size === 0) return { recipientId: e.recipientId, inboxId, pushed: 0 };

  const m = e.meta;
  const text = pushText({
    type: e.type,
    actorName: (e.actorId && names.get(e.actorId)) || someoneText(r.locale),
    taskTitle: m.taskTitle ?? null,
    projectName: m.projectName ?? null,
    statusName: m.statusName ?? null,
    excerpt: e.excerpt ?? null,
    role: m.role ?? null,
    openTaskCount: m.openTaskCount ?? null,
    dueText:
      typeof m.dueAtMs === 'number'
        ? formatDueText(m.dueAtMs, m.dueHasTime === true, r.prefs.timeZone, r.locale)
        : null,
    reminderKind: m.reminderKind ?? null,
    reminderTime:
      typeof m.dueAtMs === 'number' ? formatTime(m.dueAtMs, r.prefs.timeZone, r.locale) : null,
    ruleName: m.ruleName ?? null,
    taskCount: m.taskCount ?? null,
    approved: m.approved ?? null,
    toApprove: m.toApprove ?? null,
    projectCount: m.projectCount ?? null,
    personName: (e.type === 'approver_changed' && m.personId && names.get(m.personId)) || null,
    locale: r.locale,
  });
  if (!text) return { recipientId: e.recipientId, inboxId, pushed: 0 };
  const badge = await countUnread(db, e.recipientId);
  const list = [...tokens.keys()];
  const results = await sender(buildPushMessage(e, inboxId, badge, list, text));
  const dead = results.filter(
    (x) => !x.ok && x.errorCode && DEAD_TOKEN_CODES.includes(x.errorCode),
  );
  if (dead.length) {
    const batch = db.batch();
    for (const d of dead) for (const ref of tokens.get(d.token) ?? []) batch.delete(ref);
    await batch.commit();
    logger.info('removed dead push tokens', { recipientId: e.recipientId, count: dead.length });
  }
  return { recipientId: e.recipientId, inboxId, pushed: results.filter((x) => x.ok).length };
}

/** Send one message to every device of a person and remove tokens FCM rejects. */
export async function pushToPerson(
  db: Firestore,
  pid: string,
  build: (tokens: string[]) => MulticastMessage,
  sender: PushSender = defaultSender(db),
): Promise<number> {
  const tokens = await deviceTokens(db, pid);
  if (tokens.size === 0) return 0;
  const results = await sender(build([...tokens.keys()]));
  const dead = results.filter(
    (x) => !x.ok && x.errorCode && DEAD_TOKEN_CODES.includes(x.errorCode),
  );
  if (dead.length) {
    const batch = db.batch();
    for (const d of dead) for (const ref of tokens.get(d.token) ?? []) batch.delete(ref);
    await batch.commit();
  }
  return results.filter((x) => x.ok).length;
}
