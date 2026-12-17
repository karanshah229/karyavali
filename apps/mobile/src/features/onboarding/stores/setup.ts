import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/lib/persist';

import {
  afterSignUp,
  afterStep,
  EMPTY_SETUP,
  type SetupMemory,
  type SetupStep,
} from '../domain/setup';

type SetupState = SetupMemory & {
  /** The permissions were read since the app started (data/settle-setup.ts). Not stored. */
  settled: boolean;
  markNewSignUp(pid: string): void;
  answer(step: SetupStep, pid: string): void;
};

/**
 * First-time setup memory on this device. Kept on sign-out, so nobody gets the same slide twice. The
 * key is from the intro cards this replaced (0.2.0 to 0.3.1): their `pendingFor` and `seen` mean the
 * same here, and the permission flags missing from that version read as not answered.
 */
export const useSetupStore = create<SetupState>()(
  persist(
    (set, get) => ({
      ...EMPTY_SETUP,
      settled: false,
      markNewSignUp: (pid) => set(afterSignUp(get(), pid)),
      answer: (step, pid) => set(afterStep(get(), step, pid)),
    }),
    {
      name: 'karyavali.intro',
      storage: persistStorage,
      partialize: ({ pendingFor, seen, contacts, notifications }) => ({
        pendingFor,
        seen,
        contacts,
        notifications,
      }),
    },
  ),
);
