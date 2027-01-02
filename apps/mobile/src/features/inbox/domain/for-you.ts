/**
 * "For you" (ux-spec 12.3, RFC KD-104 3.2): which Inbox rows wait for me, and which are news. Pure.
 */
import { INBOX_PAGE_SIZE, type InboxType } from '@karyavali/shared';

import {
  daysAgo,
  inboxSections,
  isAboutOneTask,
  isUnread,
  itemMs,
  latest,
  matchesFilter,
  mergeByTask,
  millisOf,
  olderSummaryIds,
  typesOf,
  type InboxDoc,
  type InboxEntry,
  type InboxFilter,
  type InboxSection,
} from './inbox-view';

/** The unread listener stops here (data/inbox.ts); older unread rows only show in their day. */
export const UNREAD_LIMIT = 500;

/** Rows of "For you" before "Show 12 more", so that news is never far away. */
export const FOR_YOU_SHOWN = 5;

/** Kinds that wait for me (RFC 3.4). Every other kind, also one newer than this build, is news. */
const FOR_YOU_TYPES: readonly InboxType[] = [
  'approval_asked',
  'approval_asked_tasks',
  'nudged',
  'nudged_tasks',
  'mentioned',
  'replied',
  'assigned',
  'assigned_tasks',
  'import_assigned',
  'sent_back',
  'approver_changed',
  'rule_paused',
  'import_stopped',
  'number_changed',
];

/** Does this kind wait for me? A due reminder only on the day it arrives. */
export function isForYou(item: InboxDoc, nowMs: number): boolean {
  return typesOf(item).some(
    (type) =>
      FOR_YOU_TYPES.includes(type) ||
      (type === 'due_reminder' && daysAgo(itemMs(item, nowMs), nowMs) <= 0),
  );
}

/** The one task this doc is about, or null. */
function taskOf(item: InboxDoc): string | null {
  const { type, meta } = latest(item);
  return item.taskId && isAboutOneTask(type, meta) ? item.taskId : null;
}

const asksApproval = (item: InboxDoc): boolean => {
  const { type, meta } = latest(item);
  if (type === 'nudged' || type === 'nudged_tasks') return !!meta.toApprove;
  return (
    type === 'approval_asked' || type === 'approval_asked_tasks' || type === 'approver_changed'
  );
};

/**
 * Does this row of "For you" ask me to approve its one task, and does that task (`waiting`) still
 * wait for me? Then it has "Approve" and "Send back" (RFC 3.3).
 */
export function canDecide(row: InboxEntry, waiting: { has(taskId: string): boolean }): boolean {
  return row.parts.some((doc) => asksApproval(doc) && waiting.has(taskOf(doc) ?? ''));
}

const READ = { toMillis: () => 0 };

const newestFirst = (items: Iterable<InboxDoc>): InboxDoc[] =>
  [...items].sort(
    (a, b) => (millisOf(b.createdAt) ?? Infinity) - (millisOf(a.createdAt) ?? Infinity) || 0,
  );

/**
 * What is unread, and what was read since I came to the Inbox (`seen`: docs that were unread then),
 * which keeps its place until I come back. Newest first.
 */
export function activeDocs(
  unread: readonly InboxDoc[],
  seen: readonly InboxDoc[],
  loaded: readonly InboxDoc[],
): InboxDoc[] {
  const byId = new Map<string, InboxDoc>();
  for (const doc of seen) byId.set(doc.id, { ...doc, readAt: doc.readAt ?? READ });
  // The two listeners answer one after the other: a new row must not show in "Today" first.
  const complete = unread.length < UNREAD_LIMIT;
  for (const doc of loaded)
    if (byId.has(doc.id) || (complete && isUnread(doc))) byId.set(doc.id, doc);
  for (const doc of unread) byId.set(doc.id, doc);
  return newestFirst(byId.values());
}

export type InboxLists = {
  /** "For you", newest first, one row per task. */
  forYou: InboxEntry[];
  /** Tasks that wait for my approval and have no row about only them in `forYou`. */
  moreApprovals: number;
  /** One of the rows is about several tasks to approve: `moreApprovals` counts those tasks too. */
  approvalList: boolean;
  /** Everything else, by day. */
  days: InboxSection<InboxEntry>[];
  /** Daily summaries older than the newest: one grey line each, never unread. */
  oldSummaries: ReadonlySet<string>;
  /** Something for "Mark all as read", in any filter. */
  hasUnread: boolean;
};

const NO_TASKS: ReadonlySet<string> = new Set();

/**
 * Splits the Inbox into "For you" and days.
 *
 * `loaded`: the docs of the filter so far, newest first ("Unread" shows the unread ones of `unread`,
 * however old); `seen`: see `activeDocs`; `waiting`: the tasks that wait for my approval now. A
 * task's newest request stays in "For you" while it waits, read or not, when it is on the first page:
 * taking it from a later page would move the list while somebody scrolls.
 */
export function inboxLists({
  filter,
  loaded,
  unread,
  seen = [],
  waiting: waitingTasks = NO_TASKS,
  nowMs,
}: {
  filter: InboxFilter;
  loaded: readonly InboxDoc[];
  unread: readonly InboxDoc[];
  seen?: readonly InboxDoc[];
  waiting?: ReadonlySet<string>;
  nowMs: number;
}): InboxLists {
  const all = activeDocs(unread, seen, loaded);
  const known = new Map([...loaded, ...all].map((doc) => [doc.id, doc]));
  const oldSummaries = olderSummaryIds(newestFirst(known.values()));
  const active = all.filter((doc) => !oldSummaries.has(doc.id) && matchesFilter(doc, filter));
  const items = filter === 'unread' ? active : loaded;
  const waiting = filter === 'all' ? waitingTasks : NO_TASKS;

  const forYou = new Map<string, InboxDoc>();
  const tasks = new Set<string>();
  for (const doc of active) {
    if (!isForYou(doc, nowMs)) continue;
    forYou.set(doc.id, doc);
    const task = taskOf(doc);
    if (task) tasks.add(task);
  }
  // Unread news about the same task joins its row.
  for (const doc of active) if (tasks.has(taskOf(doc) ?? '')) forYou.set(doc.id, doc);

  const asked = new Set<string>();
  let approvalList = false;
  for (const doc of forYou.values()) {
    if (!asksApproval(doc)) continue;
    const task = taskOf(doc);
    if (task) asked.add(task);
    else approvalList = true;
  }
  for (const doc of items.slice(0, INBOX_PAGE_SIZE)) {
    const task = taskOf(doc);
    if (!task || !waiting.has(task) || asked.has(task) || !asksApproval(doc)) continue;
    asked.add(task);
    forYou.set(doc.id, doc);
  }

  const quiet = (row: InboxEntry) =>
    oldSummaries.has(row.id) && isUnread(row) ? { ...row, readAt: READ } : row;
  const news = items.filter((doc) => !forYou.has(doc.id));
  return {
    forYou: mergeByTask(newestFirst(forYou.values())).map((row) => ({
      ...row,
      reason: row.parts.find((p) => isForYou(p, nowMs))?.id,
    })),
    moreApprovals: [...waiting].filter((task) => !asked.has(task)).length,
    approvalList,
    days: inboxSections(news, nowMs).map((s) => ({ ...s, data: s.data.map(quiet) })),
    oldSummaries,
    hasUnread: all.some((doc) => isUnread(doc) && !oldSummaries.has(doc.id)),
  };
}

/** The number on the tab: unread rows of "For you" (KD-104). Read approvals do not count. */
export function forYouCount(unread: readonly InboxDoc[], nowMs: number): number {
  return inboxLists({ filter: 'all', loaded: [], unread, nowMs }).forYou.length;
}
