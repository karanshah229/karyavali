/**
 * Tabs of the shell (ux-spec S1, 12.2): Inbox joined in M2b, Settings in D3. Settings is
 * remembered too, so a language change (D16, which re-mounts the screens) stays on Settings.
 */
export type ShellTab = 'my-tasks' | 'projects' | 'inbox' | 'search' | 'settings';

/** URL of My Tasks, the home tab ((app)/(tabs)/(my-tasks)/index). */
export const HOME_PATH = '/';

const TAB_PATHS: Record<ShellTab, string> = {
  'my-tasks': HOME_PATH,
  projects: '/projects',
  inbox: '/inbox',
  search: '/search',
  settings: '/profile',
};

/** URL of a tab root. */
export function pathForTab(tab: ShellTab | null | undefined): string {
  return tab ? TAB_PATHS[tab] : HOME_PATH;
}

/** Tab whose root is this URL, or null (auth screens, pushed screens). */
export function tabForPath(pathname: string | null | undefined): ShellTab | null {
  const match = (Object.keys(TAB_PATHS) as ShellTab[]).find((tab) => TAB_PATHS[tab] === pathname);
  return match ?? null;
}

/**
 * Where to open the shell (ux-spec S1, A1): a cold-start deep link when there is one, else the
 * last tab used on this phone, or My Tasks when there is none (first launch after sign-up; it is
 * cleared on sign-out).
 */
export function entryTarget(lastTab: ShellTab | null | undefined, link?: string | null): string {
  return link || pathForTab(lastTab);
}

/** True when the shell opened somewhere other than where it should (e.g. Search after sign-in). */
export function shouldRedirect(entryPath: string | null | undefined, target: string): boolean {
  return (entryPath ?? HOME_PATH) !== target;
}
