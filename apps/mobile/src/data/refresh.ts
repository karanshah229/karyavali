import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
} from '@react-native-firebase/firestore';

import { COL } from '@karyavali/shared';

import { db } from '@/lib/firebase';

import { restartFailedQueries } from './subscribe';

/** How long one try waits for the server. */
export const REFRESH_TIMEOUT_MS = 6000;

function askServer(pid: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), REFRESH_TIMEOUT_MS);
  });
  const answer = getDocFromServer(doc(db(), COL.people, pid)).then(() => undefined);
  return Promise.race([answer, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Pull to refresh (KD-74). Every screen already listens live, and all listeners share one
 * connection with this read, so a server answer here means they are up to date: one document read
 * instead of loading every list again. When no answer comes, the connection may be stuck (weak
 * signal), so it is opened again and asked once more; listeners then resume where they stopped.
 * Rejects when the server cannot be reached.
 */
export async function refreshFromServer(pid: string): Promise<void> {
  restartFailedQueries();
  try {
    await askServer(pid);
  } catch {
    try {
      await disableNetwork(db());
    } finally {
      await enableNetwork(db());
    }
    await askServer(pid);
  }
}
