import {
  collection,
  doc,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from '@react-native-firebase/firestore';
import * as React from 'react';

import {
  buildNumberChangedItem,
  COL,
  INBOX_PAGE_SIZE,
  MENTION_INBOX_TYPES,
  numberChangedItemId,
  paths,
  setInboxRead,
  type BulkListPage,
  type BulkListTask,
  type InboxItem,
  type Person,
  type TimestampLike,
} from '@karyavali/shared';

import { ts } from '@/data/mutations';
import { useLiveDoc, useLiveQuery } from '@/data/subscribe';
import type { ListState } from '@/data/types';
import { commit } from '@/data/write';
import { useNow } from '@/features/tasks/hooks/use-now';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

import { forYouCount, UNREAD_LIMIT } from '../domain/for-you';

import type { InboxDoc, InboxFilter } from '../domain/inbox-view';

/**
 * Inbox reads and writes (ux-spec 12.3, data-model E23, shared notifications.ts). Rows are
 * Function-written; the owner only flips `readAt` and files their own `number_changed` rows.
 * Live and offline-first like every other listener (marking read offline syncs later).
 */

const usePid = () => useAuthStore((s) => s.pid);
const inboxCol = (pid: string) => collection(db(), `${paths.person(pid)}/${COL.inbox}`);

export function toInboxDoc(
  id: string,
  d: Partial<InboxItem<TimestampLike>>,
  pending = false,
): InboxDoc | null {
  if (!d.type) return null;
  const meta = d.meta ?? {};
  return {
    id,
    type: d.type,
    types: d.types?.length ? d.types : [d.type],
    count: d.count ?? 1,
    mergeable: d.mergeable ?? false,
    projectId: d.projectId ?? null,
    taskId: d.taskId ?? null,
    commentId: d.commentId ?? null,
    actorIds: d.actorIds ?? [],
    excerpt: d.excerpt ?? null,
    groupKey: d.groupKey ?? id,
    meta,
    last: d.last ?? { type: d.type, actorId: d.actorIds?.[0] ?? null, meta },
    createdAt: (d.createdAt ?? null) as TimestampLike,
    firstAt: (d.firstAt ?? d.createdAt ?? null) as TimestampLike,
    readAt: d.readAt ?? null,
    resolvedAt: d.resolvedAt ?? null,
    pending,
  };
}

/**
 * With an estimate for `readAt` until the server has set it: without one it reads as null, so a row
 * marked as read offline would keep its dot (KD-104).
 */
const mapRow = (d: QueryDocumentSnapshot<DocumentData>, meta: { pending: boolean }) =>
  toInboxDoc(
    d.id,
    d.data({ serverTimestamps: 'estimate' }) as Partial<InboxItem<TimestampLike>>,
    meta.pending,
  );

/**
 * All or the mentions, newest first, `pages` × 50 rows (12.3: the next page loads on scroll). Keeps showing the previous rows while a bigger page attaches (no flash).
 *
 * `loading` also while nothing is stored here and the server has not answered (KD-66). After that,
 * no rows without `answered` means "could not load", not "nothing there" (KD-104).
 */
export function useInbox(
  filter: Exclude<InboxFilter, 'unread'>,
  pages: number,
): ListState<InboxDoc> & { hasMore: boolean } {
  const pid = usePid();
  const size = Math.max(1, pages) * INBOX_PAGE_SIZE;
  const state = useLiveQuery(
    pid ? `inbox:${pid}:${filter}:${size}` : null,
    () =>
      filter === 'mentions'
        ? query(
            inboxCol(pid as string),
            where('type', 'in', [...MENTION_INBOX_TYPES]),
            orderBy('createdAt', 'desc'),
            limit(size),
          )
        : query(inboxCol(pid as string), orderBy('createdAt', 'desc'), limit(size)),
    mapRow,
  );
  // Last answered rows of this filter (state derived during render, no ref reads).
  const [kept, setKept] = React.useState<{ filter: InboxFilter; data: InboxDoc[] } | null>(null);
  const waiting = state.loading || !!state.unconfirmed;
  if (!waiting && (kept?.data !== state.data || kept.filter !== filter))
    setKept({ filter, data: state.data });
  const previous = kept?.filter === filter ? kept.data : null;
  const data = waiting && previous ? previous : state.data;
  return {
    data,
    loading: waiting && !previous,
    error: state.error,
    answered: !waiting && !!state.answered,
    hasMore: !waiting && state.data.length >= size,
  };
}

/** Every unread row ("For you", tab badge, "Mark all as read"); includes local, unsynced changes. */
export function useUnreadInbox(): ListState<InboxDoc> {
  const pid = usePid();
  return useLiveQuery(
    pid ? `inbox-unread:${pid}` : null,
    () => query(inboxCol(pid as string), where('readAt', '==', null), limit(UNREAD_LIMIT)),
    mapRow,
  );
}

/** KD-48: the tasks behind a "moved 12 tasks" row, as they were then, in order. */
export function useInboxTaskList(itemId: string): ListState<BulkListTask> {
  const pid = usePid();
  const state = useLiveQuery(
    pid && itemId ? `inbox-tasks:${pid}:${itemId}` : null,
    () => query(collection(db(), paths.inboxTaskPages(pid as string, itemId)), orderBy('index')),
    (d) => (d.data() as Partial<BulkListPage>).tasks ?? [],
  );
  return React.useMemo(() => ({ ...state, data: state.data.flat() }), [state]);
}

export type OwnPerson = { inboxUnread: number | null; claimedAtMs: number | null };

/** My own people doc: the server's unread counter and when I signed up (welcome card). */
export function useOwnPerson(): OwnPerson | null {
  const pid = usePid();
  return useLiveDoc(
    pid ? `own-person:${pid}` : null,
    () => doc(db(), paths.person(pid as string)),
    (d) => {
      const p = (d.data() ?? {}) as Partial<Person<TimestampLike>>;
      return {
        inboxUnread: typeof p.inboxUnread === 'number' ? p.inboxUnread : null,
        claimedAtMs: p.claimedAt?.toMillis?.() ?? null,
      };
    },
  ).data;
}

/**
 * The number on the Inbox tab: unread rows of "For you" (KD-104). Nothing while the listener is
 * loading: the server's own counter also counts news, so it would show a higher number first.
 */
export function useForYouCount(): number {
  const unread = useUnreadInbox().data;
  const nowMs = useNow();
  return React.useMemo(() => forYouCount(unread, nowMs), [unread, nowMs]);
}

/** Rows created before I signed up (welcome card, E31), newest first. */
export function useItemsBeforeClaim(claimedAtMs: number | null, enabled: boolean) {
  const pid = usePid();
  return useLiveQuery(
    enabled && pid && claimedAtMs ? `inbox-before:${pid}:${claimedAtMs}` : null,
    () =>
      query(
        inboxCol(pid as string),
        where('createdAt', '<', ts(claimedAtMs as number)),
        orderBy('createdAt', 'desc'),
        limit(INBOX_PAGE_SIZE),
      ),
    mapRow,
  );
}

/** Mark one row read or unread (never awaited; offline it syncs later). */
export function setRead(itemId: string, read: boolean): void {
  const pid = useAuthStore.getState().pid;
  if (!pid) return;
  commit(
    updateDoc(
      doc(db(), paths.inboxItem(pid, itemId)),
      setInboxRead(read, serverTimestamp()) as DocumentData,
    ),
    { label: read ? 'Mark as read' : 'Mark as unread' },
  );
}

/** Marks several as read (one row can hold several; "Mark all as read"): one batch per 400. */
export function markRead(itemIds: readonly string[]): void {
  const pid = useAuthStore.getState().pid;
  if (!pid || itemIds.length === 0) return;
  for (let i = 0; i < itemIds.length; i += 400) {
    const batch = writeBatch(db());
    for (const id of itemIds.slice(i, i + 400))
      batch.update(
        doc(db(), paths.inboxItem(pid, id)),
        setInboxRead(true, serverTimestamp()) as DocumentData,
      );
    commit(batch.commit(), { label: 'Mark as read' });
  }
}

/** F9 "Decide later": files "{name}'s number changed. Review" (E32). Returns the row id. */
export function fileNumberChanged(input: {
  personId: string;
  contactName: string | null;
  oldPhoneE164: string;
  newPhoneE164: string;
  timeZone: string;
}): string | null {
  const pid = useAuthStore.getState().pid;
  if (!pid) return null;
  const id = numberChangedItemId(input.personId, input.newPhoneE164);
  const item = buildNumberChangedItem({ ...input, nowMs: Date.now() }, serverTimestamp());
  commit(setDoc(doc(db(), paths.inboxItem(pid, id)), item as unknown as DocumentData), {
    label: 'Number changed',
  });
  return id;
}

/** P8 confirmed: the number_changed row stops reopening P8 and reads as read. */
export function resolveNumberChanged(itemId: string): void {
  const pid = useAuthStore.getState().pid;
  if (!pid) return;
  commit(
    updateDoc(doc(db(), paths.inboxItem(pid, itemId)), {
      resolvedAt: serverTimestamp(),
      readAt: serverTimestamp(),
    }),
    { label: 'Number changed' },
  );
}
