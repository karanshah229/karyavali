import { doc, getDoc } from '@react-native-firebase/firestore';
import { router } from 'expo-router';

import { paths } from '@karyavali/shared';

import { setRead } from '@/features/inbox/data/inbox';
import { targetOf, type InboxDoc, type InboxTarget } from '@/features/inbox/domain/inbox-view';
import { INBOX_PATH, openInboxTarget } from '@/features/inbox/navigation';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';

import { pushTarget } from '../domain/push-logic';

/** The part of a push both phones and browsers have. */
export type PushMessage = { data?: { [key: string]: unknown } };

/** Opens what a tapped push points at, on the Inbox tab, and marks the row read (12.16). */
export function openFromPush(message: PushMessage | null): void {
  const parsed = pushTarget(message?.data as Record<string, unknown> | undefined);
  if (!parsed) return;
  if (parsed.inboxId) setRead(parsed.inboxId, true);
  // M3 daily summary: My Tasks when there is anything to do or approve (the row knows; 12A.15).
  if (message?.data?.type === 'daily_summary' && parsed.inboxId) {
    void openDigest(parsed.inboxId);
    return;
  }
  // KD-49: a nudge about several tasks opens J3 or My Tasks; the row knows which.
  if (message?.data?.type === 'nudged_tasks' && parsed.inboxId && !message.data.taskId) {
    void openFromRow(parsed.inboxId, parsed.target);
    return;
  }
  useUiStore.getState().setLastTab('inbox');
  router.navigate(INBOX_PATH as never);
  // Let the tab switch land before pushing the target on top.
  setTimeout(() => openInboxTarget(router as never, parsed.target), 50);
}

async function openDigest(inboxId: string): Promise<void> {
  const pid = useAuthStore.getState().pid;
  let target: InboxTarget = { kind: 'none' };
  try {
    const data = pid ? (await getDoc(doc(db(), paths.inboxItem(pid, inboxId)))).data() : undefined;
    if (data) target = targetOf({ ...(data as InboxDoc), id: inboxId });
  } catch {
    // Offline and not cached: fall back to the Inbox.
  }
  if (target.kind === 'my-tasks') {
    openInboxTarget(router as never, target);
    return;
  }
  useUiStore.getState().setLastTab('inbox');
  router.navigate(INBOX_PATH as never);
}

/** Reads the Inbox row for its tap target (falls back to the push's own target). */
async function openFromRow(inboxId: string, fallback: ReturnType<typeof targetOf>): Promise<void> {
  const pid = useAuthStore.getState().pid;
  let target = fallback;
  try {
    const data = pid ? (await getDoc(doc(db(), paths.inboxItem(pid, inboxId)))).data() : undefined;
    if (data) target = targetOf({ ...(data as InboxDoc), id: inboxId });
  } catch {
    // Offline and not cached: the push's own target.
  }
  useUiStore.getState().setLastTab('inbox');
  router.navigate(INBOX_PATH as never);
  setTimeout(() => openInboxTarget(router as never, target), 50);
}
