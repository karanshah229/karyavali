import { usePathname, useRouter } from 'expo-router';
import * as React from 'react';

import { useUiStore, whenUiHydrated } from '@/stores/ui';

import { pathOnly, takeEntryLink } from './entry-link';
import { entryTarget, shouldRedirect, tabForPath } from './home-route';

/**
 * Shell entry and tab memory (ux-spec S1):
 * - on entering the signed-in area, open the last tab used on this phone, or My Tasks the first
 *   time (after sign-up). This also fixes the auth redirect landing on whichever tab matched the
 *   previous URL. A cold-start deep link (entry-link.ts) wins over the last tab, once;
 * - afterwards, remember each tab the user switches to.
 */
export function useTabMemory() {
  const router = useRouter();
  const pathname = usePathname();
  const [entryPath] = React.useState(pathname);
  const [target, setTarget] = React.useState<string | null>(null);
  const arrived = React.useRef(false);
  // The entry target is worked out once (the launch link can be taken only once), and the
  // redirect happens once, even if the effect re-runs.
  const entry = React.useRef<Promise<string> | null>(null);
  const redirected = React.useRef(false);

  React.useEffect(() => {
    let active = true;
    entry.current ??= Promise.all([whenUiHydrated(), takeEntryLink()]).then(([, link]) =>
      entryTarget(useUiStore.getState().lastTab, link),
    );
    void entry.current.then((next) => {
      if (!active || redirected.current) return;
      redirected.current = true;
      if (shouldRedirect(entryPath, next)) router.replace(next as never);
      setTarget(pathOnly(next));
    });
    return () => {
      active = false;
    };
  }, [entryPath, router]);

  React.useEffect(() => {
    if (!target) return;
    // Ignore the URL the shell opened on until the entry redirect has landed (a deep link's URL
    // may differ slightly from the target, so leaving the entry URL also counts as arrived).
    if (!arrived.current) {
      if (pathname !== target && pathname === entryPath) return;
      arrived.current = true;
    }
    const tab = tabForPath(pathname);
    if (tab && useUiStore.getState().lastTab !== tab) useUiStore.getState().setLastTab(tab);
  }, [pathname, target, entryPath]);
}
