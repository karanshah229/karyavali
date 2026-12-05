import type { Href } from 'expo-router';

/** P11, P12 and P13 routes inside P1's stack (ux-spec 12B.12: push in P1's stack). */
export const IMPORT_EXPORT_HREF = '/profile/import-export' as Href;

export function importExportHref(): Href {
  return IMPORT_EXPORT_HREF;
}

/** P13; with `importId`, opens that import's progress step (running, done or stopped). */
export function importHref(importId?: string | null): Href {
  return (
    importId ? `/profile/import?importId=${encodeURIComponent(importId)}` : '/profile/import'
  ) as Href;
}

/** P12 as a push (from P11). */
export function exportHref(scope: 'project' | 'all', projectId?: string | null): Href {
  const q = projectId ? `&projectId=${encodeURIComponent(projectId)}` : '';
  return `/profile/export?scope=${scope}${q}` as Href;
}
