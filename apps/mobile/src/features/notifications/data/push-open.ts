import { doc, getDoc } from '@react-native-firebase/firestore';
import { router } from 'expo-router';

import { paths } from '@karyavali/shared';

import { setRead } from '@/features/inbox/data/inbox';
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
  // M3 daily summary: My Tasks when anything is due or overdue (the row knows; 12A.15).
  if (message?.data?.type === 'daily_summary' && parsed.inboxId) {
    void openDigest(parsed.inboxId);
    return;
  }
  useUiStore.getState().setLastTab('inbox');
  router.navigate(INBOX_PATH as never);
  // Let the tab switch land before pushing the target on top.
  setTimeout(() => openInboxTarget(router as never, parsed.target), 50);
}

async function openDigest(inboxId: string): Promise<void> {
  const pid = useAuthStore.getState().pid;
  let meta: { dueToday?: number | null; overdue?: number | null } = {};
  try {
    if (pid)
      meta = ((await getDoc(doc(db(), paths.inboxItem(pid, inboxId)))).data()?.meta ??
        {}) as typeof meta;
  } catch {
    // Offline and not cached: fall back to the Inbox.
  }
  if (meta.dueToday || meta.overdue) {
    openInboxTarget(router as never, { kind: 'my-tasks' });
    return;
  }
  useUiStore.getState().setLastTab('inbox');
  router.navigate(INBOX_PATH as never);
}
