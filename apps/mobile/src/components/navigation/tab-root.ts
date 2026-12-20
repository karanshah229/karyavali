import {
  CommonActions,
  type NavigationAction,
  type NavigationState,
  type PartialState,
} from 'expo-router/react-navigation';

/**
 * First screen of each tab's stack: what a second press on the active tab goes back to (KD-31).
 * Keys are the tab routes as the tab navigators name them, with and without the group brackets
 * (native tabs name them `(projects)`; web triggers `projects`).
 */
const TAB_ROOTS: Record<string, string> = {
  'my-tasks': 'index',
  projects: 'projects',
  search: 'search',
  inbox: 'inbox',
  settings: 'profile/index',
};

/** Root screen of a tab route (`(projects)` or `projects`), or null for an unknown tab. */
export function tabRootScreen(tabRouteName: string): string | null {
  return TAB_ROOTS[bare(tabRouteName)] ?? null;
}

type State = NavigationState | PartialState<NavigationState>;

/**
 * Pressing the tab that is already open goes back to its first screen, as phones do (KD-31). The
 * tab's stack pops to the top itself when its first screen is underneath; this covers the stack
 * that does not have it, e.g. a project opened from task detail's breadcrumb (a second tab shell
 * pushed over the first, whose Projects stack starts at that project). Returns the reset for that
 * stack, or null when there is nothing to do here.
 */
export function tabRootReset(
  tabsState: State | undefined,
  tabRouteName: string,
): (NavigationAction & { target: string }) | null {
  const root = tabRootScreen(tabRouteName);
  const tab = bare(tabRouteName);
  const stack = tabsState?.routes.find((route) => bare(route.name) === tab)?.state;
  // Only a complete (rendered) stack can be reset: RESET takes a whole state, not a partial one.
  if (!root || !stack || stack.stale !== false || stack.routes.length === 0) return null;
  if (stack.routes[0]?.name === root || !stack.routeNames.includes(root)) return null;
  const { key, routeKeySeq, routeNames, type } = stack;
  return {
    ...CommonActions.reset({
      key,
      routeKeySeq,
      routeNames,
      type,
      stale: false,
      index: 0,
      routes: [{ name: root }],
    }),
    target: key,
  };
}

/** The navigation calls tabRootReset needs: the tab navigator's state and a dispatch. */
type TabsNavigation = { getState(): State | undefined; dispatch(action: NavigationAction): void };

/** Applies tabRootReset to a tab navigator; true when it reset the tab's stack. */
export function resetTabToRoot(navigation: TabsNavigation, tabRouteName: string): boolean {
  const action = tabRootReset(navigation.getState(), tabRouteName);
  if (action) navigation.dispatch(action);
  return action !== null;
}

function bare(tabRouteName: string): string {
  return tabRouteName.replace(/^\((.*)\)$/, '$1');
}
