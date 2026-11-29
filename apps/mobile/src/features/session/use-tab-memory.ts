import { usePathname, useRouter } from 'expo-router';
import * as React from 'react';

import { useUiStore, whenUiHydrated } from '@/stores/ui';

import { entryTarget, shouldRedirect, tabForPath } from './home-route';

/**
 * Shell entry and tab memory (ux-spec S1):
 * - on entering the signed-in area, open the last tab used on this phone, or My Tasks the first
 *   time (after sign-up). This also fixes the auth redirect landing on whichever tab matched the
 *   previous URL;
 * - afterwards, remember each tab the user switches to.
 */
export function useTabMemory() {
  const router = useRouter();
  const pathname = usePathname();
  const [entryPath] = React.useState(pathname);
  const [target, setTarget] = React.useState<string | null>(null);
  const arrived = React.useRef(false);

  React.useEffect(() => {
    let active = true;
    void whenUiHydrated().then(() => {
      if (!active) return;
      const next = entryTarget(useUiStore.getState().lastTab);
      if (shouldRedirect(entryPath, next)) router.replace(next as never);
      setTarget(next);
    });
    return () => {
      active = false;
    };
  }, [entryPath, router]);

  React.useEffect(() => {
    if (!target) return;
    // Ignore the URL the shell opened on until the entry redirect has landed.
    if (!arrived.current) {
      if (pathname !== target) return;
      arrived.current = true;
    }
    const tab = tabForPath(pathname);
    if (tab && useUiStore.getState().lastTab !== tab) useUiStore.getState().setLastTab(tab);
  }, [pathname, target]);
}
