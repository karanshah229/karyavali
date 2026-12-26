import * as React from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { DEFAULT_FILTERS, type BoardFilters } from '@/data/board';
import { persistStorage } from '@/lib/persist';

export type ProjectView = 'board' | 'list' | 'table' | 'calendar' | 'swimlanes';
export const PROJECT_VIEWS: readonly ProjectView[] = [
  'board',
  'list',
  'table',
  'calendar',
  'swimlanes',
];
/** M4: a Select field as `field:{fieldId}` (12B.6). */
export type LanesBy = 'assignee' | 'priority' | 'tag' | `field:${string}`;

type ProjectPrefs = {
  /** Stored only once the user picks a view (F-5a); unset opens on DEFAULT_VIEW. */
  view?: ProjectView;
  /** M3 J17: optional Table columns shown (null = the defaults). Fixed order, show/hide only. */
  tableColumns?: string[] | null;
  /** M3 J16: lanes, null = the default for the project (Assignee with 2+ people, else Priority). */
  lanesBy?: LanesBy | null;
  /** M3 J16: collapsed lane keys (collapsing a lane collapses it in every column). */
  collapsedLanes?: string[];
  filters: BoardFilters;
  /** List view: collapsed section keys (status ids or group keys). */
  collapsed: string[];
  /** List view: sections the user toggled (so Done's default "collapsed when > 5" stops applying). */
  touched: string[];
};

/** F-5a: a project opens in List view until the user picks another view for it. */
export const DEFAULT_VIEW: ProjectView = 'list';

const DEFAULT_PREFS: ProjectPrefs = {
  filters: DEFAULT_FILTERS,
  collapsed: [],
  touched: [],
};

type BoardPrefsState = {
  byProject: Record<string, ProjectPrefs>;
  setView(projectId: string, view: ProjectView): void;
  setFilters(projectId: string, filters: BoardFilters): void;
  resetFilters(projectId: string): void;
  toggleSection(projectId: string, key: string, collapsed: boolean): void;
  setTableColumns(projectId: string, columns: string[] | null): void;
  setLanesBy(projectId: string, lanesBy: LanesBy): void;
  setCollapsedLanes(projectId: string, keys: string[]): void;
  reset(): void;
};

type ByProject = BoardPrefsState['byProject'];

/**
 * Changes made while the saved choices are still being read (null afterwards). They are made again
 * on top of the saved ones, which would otherwise replace them.
 */
let early: ((saved: ByProject) => ByProject)[] | null = [];

/**
 * Device-local per-project view memory (ux-spec E11, J3, J4): last view, filters and sort,
 * collapsed List sections. Not synced.
 */
export const useBoardPrefs = create<BoardPrefsState>()(
  persist(
    (set) => {
      const change = (fn: (byProject: ByProject) => ByProject) => {
        early?.push(fn);
        set((s) => ({ byProject: fn(s.byProject) }));
      };
      const patch = (projectId: string, fn: (p: ProjectPrefs) => Partial<ProjectPrefs>) =>
        change((byProject) => {
          const current = byProject[projectId] ?? DEFAULT_PREFS;
          return { ...byProject, [projectId]: { ...current, ...fn(current) } };
        });
      return {
        byProject: {},
        setView: (projectId, view) => patch(projectId, () => ({ view })),
        setFilters: (projectId, filters) => patch(projectId, () => ({ filters })),
        resetFilters: (projectId) =>
          patch(projectId, (p) => ({
            filters: { ...DEFAULT_FILTERS, group: p.filters.group },
          })),
        toggleSection: (projectId, key, collapsed) =>
          patch(projectId, (p) => ({
            collapsed: collapsed
              ? [...new Set([...p.collapsed, key])]
              : p.collapsed.filter((k) => k !== key),
            touched: [...new Set([...p.touched, key])],
          })),
        setTableColumns: (projectId, tableColumns) => patch(projectId, () => ({ tableColumns })),
        setLanesBy: (projectId, lanesBy) => patch(projectId, () => ({ lanesBy })),
        setCollapsedLanes: (projectId, collapsedLanes) =>
          patch(projectId, () => ({ collapsedLanes: [...new Set(collapsedLanes)] })),
        reset: () => change(() => ({})),
      };
    },
    {
      name: 'karyavali.board-prefs',
      storage: persistStorage,
      version: 2,
      migrate: (persisted, version) => migrateBoardPrefs(persisted, version) as BoardPrefsState,
      merge: (persisted, current) => {
        const saved = (persisted as Partial<BoardPrefsState> | undefined)?.byProject;
        if (!saved) return current;
        return { ...current, byProject: (early ?? []).reduce((all, fn) => fn(all), saved) };
      },
      onRehydrateStorage: () => () => {
        const changed = !!early?.length;
        early = null;
        // An early change was stored without the saved choices: store them together.
        if (changed) useBoardPrefs.setState({});
      },
    },
  ),
);

/**
 * v1 → v2 (F-5a): v1 wrote the old default 'board' into every project it touched (filters,
 * collapsed sections), so a stored 'board' cannot be told apart from "never chosen". Drop it so
 * those projects open on List; other stored views were picked by the user and stay.
 */
export function migrateBoardPrefs(persisted: unknown, version: number): unknown {
  if (version >= 2 || !persisted || typeof persisted !== 'object') return persisted;
  const state = persisted as { byProject?: Record<string, ProjectPrefs> };
  if (!state.byProject) return persisted;
  const byProject: Record<string, ProjectPrefs> = {};
  for (const [id, prefs] of Object.entries(state.byProject)) {
    const next = { ...prefs };
    if (next.view === 'board') delete next.view;
    byProject[id] = next;
  }
  return { ...state, byProject };
}

/** Prefs of one project with its view resolved (List until the user picks one, F-5a). */
export function useProjectPrefs(projectId: string): ProjectPrefs & { view: ProjectView } {
  const stored = useBoardPrefs((s) => s.byProject[projectId] ?? DEFAULT_PREFS);
  // No choice yet, or a view stored by a newer build that this one doesn't know: List.
  const view = stored.view && PROJECT_VIEWS.includes(stored.view) ? stored.view : DEFAULT_VIEW;
  return React.useMemo(
    () =>
      view === stored.view ? (stored as ProjectPrefs & { view: ProjectView }) : { ...stored, view },
    [stored, view],
  );
}
