import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { DEFAULT_FILTERS, type BoardFilters } from '@/data';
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
  view: ProjectView;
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

const DEFAULT_PREFS: ProjectPrefs = {
  view: 'board',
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

/**
 * Device-local per-project view memory (ux-spec E11, J3, J4): last view, filters and sort,
 * collapsed List sections. Not synced.
 */
export const useBoardPrefs = create<BoardPrefsState>()(
  persist(
    (set) => {
      const patch = (projectId: string, fn: (p: ProjectPrefs) => Partial<ProjectPrefs>) =>
        set((s) => {
          const current = s.byProject[projectId] ?? DEFAULT_PREFS;
          return { byProject: { ...s.byProject, [projectId]: { ...current, ...fn(current) } } };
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
        reset: () => set({ byProject: {} }),
      };
    },
    { name: 'karyavali.board-prefs', storage: persistStorage, version: 1 },
  ),
);

/** Prefs of one project, with defaults (stable object for the default case). */
export function useProjectPrefs(projectId: string): ProjectPrefs {
  const stored = useBoardPrefs((s) => s.byProject[projectId] ?? DEFAULT_PREFS);
  // A view stored by a newer build that this one doesn't know falls back to Board.
  return PROJECT_VIEWS.includes(stored.view) ? stored : { ...stored, view: 'board' };
}
