import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import type { PrimingReason, PushPermission } from '../domain/push-logic';

/**
 * Device-local push state: this install's device id (people/{pid}/devices/{deviceId}), whether
 * the app has asked for Android's notification permission, which priming cards were shown, when
 * first-time setup last asked, and the last known permission (not persisted; read again on app open and on return from Settings).
 */
type NotifyLocalState = {
  deviceId: string | null;
  androidAsked: boolean;
  primingShown: Partial<Record<PrimingReason, boolean>>;
  /** First-time setup offered notifications at this time (ms): the automatic cards wait a day. */
  primingSnoozedAt: number | null;
  permission: PushPermission | 'unknown';
  /** The priming card currently asked for (sheet host), with the person's name when assigning. */
  priming: { reason: PrimingReason; name: string | null } | null;
  set(patch: Partial<Omit<NotifyLocalState, 'set' | 'reset'>>): void;
  reset(): void;
};

const initial = {
  deviceId: null,
  androidAsked: false,
  primingShown: {},
  primingSnoozedAt: null,
  permission: 'unknown' as const,
  priming: null,
};

export const useNotifyLocal = create<NotifyLocalState>()(
  persist(
    (set) => ({
      ...initial,
      set: (patch) => set(patch),
      // The device id, the Android "asked" flag and the setup answer belong to the install.
      reset: () => set({ primingShown: {}, priming: null }),
    }),
    {
      name: 'karyavali.notify',
      storage: persistStorage,
      partialize: (s) => ({
        deviceId: s.deviceId,
        androidAsked: s.androidAsked,
        primingShown: s.primingShown,
        primingSnoozedAt: s.primingSnoozedAt,
      }),
    },
  ),
);
