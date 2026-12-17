import * as React from 'react';

import { useAuthStore } from '@/stores/auth';

import { settleSetup } from '../data/settle-setup';
import { nextStep, type SetupStep } from '../domain/setup';
import { useSetupStore } from '../stores/setup';

/**
 * First-time setup for the signed-in person: the slide to show, or null to open the app. `ready` is
 * false while the permissions are being read, before it is known whether a slide is needed.
 */
export function useSetup(): { step: SetupStep | null; ready: boolean } {
  const pid = useAuthStore((s) => s.pid);
  const step = useSetupStore((s) => nextStep(s, pid));
  const ready = useSetupStore((s) => s.settled);

  const needed = step !== null && !ready;
  React.useEffect(() => {
    if (needed) void settleSetup();
  }, [needed]);

  return { step, ready };
}
