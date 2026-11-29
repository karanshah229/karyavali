import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { DEFAULT_FILTERS, type BoardFilters } from '@/data';
import { persistStorage } from '@/lib/persist';

export type ProjectView = 'board' | 'list';

type ProjectPrefs = {
  view: ProjectView;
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
        reset: () => set({ byProject: {} }),
      };
    },
    { name: 'karyavali.board-prefs', storage: persistStorage, version: 1 },
  ),
);

/** Prefs of one project, with defaults (stable object for the default case). */
export function useProjectPrefs(projectId: string): ProjectPrefs {
  return useBoardPrefs((s) => s.byProject[projectId] ?? DEFAULT_PREFS);
}
