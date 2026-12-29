import { usePathname } from 'expo-router';
import * as React from 'react';

import { loadTabIcons } from '@/components/navigation/tab-icons';
import { useRouter } from '@/hooks/use-router';
import { useLocale } from '@/i18n';
import { useAuthStore } from '@/stores/auth';
import { useUiStore, whenUiHydrated } from '@/stores/ui';

import { pathOnly, takeEntryLink } from './entry-link';
import { entryTarget, shouldRedirect, tabForPath } from './home-route';
import { useLaunch } from './launch';

/** The screens open anyway after this long, should the redirect to the last tab not land. */
const ENTRY_LIMIT_MS = 1000;

/** Last shell mount in this JS session: the same person in another language means a re-mount. */
let lastShell: { pid: string | null; locale: string } | null = null;

/**
 * Shell entry and tab memory (ux-spec S1):
 * - on entering the signed-in area, open the last tab used on this phone, or My Tasks the first
 *   time (after sign-up). This also fixes the auth redirect landing on whichever tab matched the
 *   previous URL. A cold-start deep link (entry-link.ts) wins over the last tab, once;
 * - afterwards, remember each tab the user switches to.
 * A language change (D16) re-mounts the shell on the URL it was on (Settings → Language): that is
 * not a new entry, so nothing is redirected.
 *
 * Returns whether the screens can be built. A tab is chosen before that (KD-82): once the native tab
 * bar is up, it changes tab in a deferred render, seconds after the URL when there are many projects,
 * and My Tasks showed until then. A link's page is opened over the tabs, so after they are built.
 */
export function useTabMemory(): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const [entryPath] = React.useState(pathname);
  const [localeRemount] = React.useState(() => {
    const { pid } = useAuthStore.getState();
    const remount = lastShell !== null && lastShell.pid === pid && lastShell.locale !== locale;
    lastShell = { pid, locale };
    return remount;
  });
  const [target, setTarget] = React.useState<string | null>(() =>
    localeRemount ? pathOnly(entryPath) : null,
  );
  const [link, setLink] = React.useState<string | null>(null);
  const arrived = React.useRef(false);
  // The entry target is worked out once (the launch link can be taken only once), and the
  // redirect happens once, even if the effect re-runs.
  const entry = React.useRef<Promise<string> | null>(null);
  const redirected = React.useRef(false);
  const [late, setLate] = React.useState(false);

  React.useEffect(() => {
    if (localeRemount) {
      redirected.current = true;
      return;
    }
    let active = true;
    entry.current ??= Promise.all([whenUiHydrated(), takeEntryLink()]).then(([, entryLink]) =>
      entryTarget(useUiStore.getState().lastTab, entryLink),
    );
    void entry.current.then((next) => {
      if (!active || redirected.current) return;
      redirected.current = true;
      if (tabForPath(next) && shouldRedirect(entryPath, next)) router.replace(next as never);
      else if (!tabForPath(next)) setLink(next);
      setTarget(pathOnly(next));
    });
    return () => {
      active = false;
    };
  }, [entryPath, router, localeRemount]);

  React.useEffect(() => {
    if (link && shouldRedirect(entryPath, link)) router.replace(link as never);
  }, [link, entryPath, router]);

  // Once built, the screens stay, whatever the URL is.
  const [open, setOpen] = React.useState(localeRemount);
  if (!open && target && (!tabForPath(target) || pathname === target || late)) setOpen(true);
  React.useEffect(() => {
    if (!target || open) return;
    const timer = setTimeout(() => setLate(true), ENTRY_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [target, open]);

  React.useEffect(() => {
    if (!target) return;
    // Ignore the URL the shell opened on until the entry redirect has landed (a deep link's URL
    // may differ slightly from the target, so leaving the entry URL also counts as arrived).
    if (!arrived.current) {
      if (pathname !== target && pathname === entryPath) return;
      arrived.current = true;
      // The splash was waiting for this screen, and for the tab bar's icons (KD-82).
      void loadTabIcons().then(() => useLaunch.getState().setFirstScreenReady());
    }
    const tab = tabForPath(pathname);
    if (tab && useUiStore.getState().lastTab !== tab) useUiStore.getState().setLastTab(tab);
  }, [pathname, target, entryPath]);

  return open;
}
