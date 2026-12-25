import * as React from 'react';
import { Platform, RefreshControl } from 'react-native';

import { toast } from '@/components/ui/toast';
import { refreshFromServer } from '@/data/refresh';
import { S } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { isOnlineNow } from './use-network';

/** Shown at least this long, so a fast answer does not look like nothing happened. */
export const MIN_SPIN_MS = 500;

/**
 * `refreshControl` for a scrolling list on the phone (KD-74): pulling down checks with the server
 * and says so when it cannot be reached. Undefined in browsers, which have their own reload.
 */
export function usePullToRefresh({ enabled = true }: { enabled?: boolean } = {}) {
  const pid = useAuthStore((s) => s.pid);
  const [refreshing, setRefreshing] = React.useState(false);
  if (Platform.OS === 'web' || !pid) return undefined;

  const onRefresh = async () => {
    setRefreshing(true);
    const spin = new Promise((resolve) => setTimeout(resolve, MIN_SPIN_MS));
    try {
      if (!(await isOnlineNow())) throw new Error('offline');
      await refreshFromServer(pid);
    } catch {
      toast(S.common.refreshFailed);
    }
    await spin;
    setRefreshing(false);
  };
  return (
    <RefreshControl enabled={enabled} refreshing={refreshing} onRefresh={() => void onRefresh()} />
  );
}
