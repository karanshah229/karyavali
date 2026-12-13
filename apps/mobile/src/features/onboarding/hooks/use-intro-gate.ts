import { usePathname, useRouter } from 'expo-router';
import * as React from 'react';

import { entryTarget } from '@/features/session/home-route';
import { useAuthStore } from '@/stores/auth';
import { useUiStore, whenUiHydrated } from '@/stores/ui';

import { shouldShowIntro } from '../domain/intro';
import { useIntroStore, whenIntroHydrated } from '../stores/intro';

export const INTRO_PATH = '/intro';

/**
 * Opens O6 Intro over the shell for a new sign-up (D18), once the shell has landed on its entry
 * tab (useTabMemory may still be redirecting). Also reopens it after the app was closed mid-way.
 */
export function useIntroGate() {
  const router = useRouter();
  const pathname = usePathname();
  const pid = useAuthStore((s) => s.pid);
  const pending = useIntroStore((s) => shouldShowIntro(s, pid));
  const [ready, setReady] = React.useState(false);
  const opened = React.useRef(false);

  React.useEffect(() => {
    let active = true;
    void Promise.all([whenIntroHydrated(), whenUiHydrated()]).then(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (!pending) {
      opened.current = false;
      return;
    }
    if (!ready || opened.current) return;
    if (pathname !== entryTarget(useUiStore.getState().lastTab)) return;
    opened.current = true;
    router.push(INTRO_PATH as never);
  }, [pending, ready, pathname, router]);
}
