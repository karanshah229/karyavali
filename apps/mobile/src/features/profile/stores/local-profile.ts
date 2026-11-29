import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

/**
 * Profile changes that live on this phone until the server has them (ux-spec O5: "Profile saves
 * locally first"; P2 "Photo didn't upload. Try again.").
 */
type LocalProfileState = {
  /** Name saved while offline (or before updateProfile returned); flushed when online. */
  pendingName: string | null;
  /** Local file of a photo that is uploading or failed to upload. */
  localAvatarUri: string | null;
  photoState: 'idle' | 'uploading' | 'failed';
  setPendingName(name: string | null): void;
  setPhoto(uri: string | null, state: LocalProfileState['photoState']): void;
  reset(): void;
};

const initial = { pendingName: null, localAvatarUri: null, photoState: 'idle' as const };

export const useLocalProfile = create<LocalProfileState>()(
  persist(
    (set) => ({
      ...initial,
      setPendingName: (pendingName) => set({ pendingName }),
      setPhoto: (localAvatarUri, photoState) => set({ localAvatarUri, photoState }),
      reset: () => set(initial),
    }),
    { name: 'karyavali.local-profile', storage: persistStorage },
  ),
);
