import * as React from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { TimeStyle } from '@karyavali/shared';

import { persistStorage } from '@/lib/persist';
import { useAuthStore } from '@/stores/auth';

import { formatDateTime, formatTimeAgo } from './format';

type TimeStyleState = {
  /** Whose choice it is: nobody else who signs in here gets it. */
  pid: string | null;
  style: TimeStyle;
  follow(pid: string, style: TimeStyle): void;
  reset(): void;
};

/**
 * "Show times as" (KD-98). The setting is `prefs/main.timeStyle`, followed by `useSignedInEffects`;
 * this copy on the device is there at once when the app starts.
 */
export const useTimeStyleStore = create<TimeStyleState>()(
  persist(
    (set, get) => ({
      pid: null,
      style: 'ago',
      follow: (pid, style) => {
        if (get().pid !== pid || get().style !== style) set({ pid, style });
      },
      reset: () => set({ pid: null, style: 'ago' }),
    }),
    {
      name: 'karyavali.time-style',
      storage: persistStorage,
      partialize: ({ pid, style }) => ({ pid, style }),
    },
  ),
);

/** The style of the person signed in; re-renders when it changes. */
export function useTimeStyle(): TimeStyle {
  const pid = useAuthStore((s) => s.pid);
  return useTimeStyleStore((s) => (s.pid === pid && s.style === 'date' ? 'date' : 'ago'));
}

export type TimeAgo = (
  ms: number,
  nowMs: number,
  /** Other words for the time passed ("2m" in the Inbox). */
  ago?: (ms: number, nowMs: number) => string,
) => string;

/**
 * Writes a past moment the way the person chose: "9 h ago" or "31 Dec 08:20". Every "x ago" on
 * screen comes from here, so the setting is looked at in one place.
 */
export function useTimeAgo(): TimeAgo {
  const style = useTimeStyle();
  return React.useCallback(
    (ms, nowMs, ago = formatTimeAgo) =>
      style === 'date' ? formatDateTime(ms, nowMs) : ago(ms, nowMs),
    [style],
  );
}
