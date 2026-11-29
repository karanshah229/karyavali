import type { DocState, ProjectDoc } from '@/data/types';

export type ProjectViewState =
  { kind: 'ready'; project: ProjectDoc } | { kind: 'loading' } | { kind: 'unavailable' };

/**
 * What J3 shows (ux-spec J3, §9.6). The project comes from its own document listener, else from
 * the live projects list, which has a just-created project from the local write at once (even
 * while the document listener is still waiting or retrying). "Unavailable" only when neither has
 * it and the document listener has finished (a server-confirmed miss, or retries exhausted).
 */
export function projectViewState(
  doc: Pick<DocState<ProjectDoc>, 'data' | 'loading'>,
  listed: ProjectDoc | null | undefined,
): ProjectViewState {
  const project = doc.data ?? listed ?? null;
  if (project) return { kind: 'ready', project };
  return doc.loading ? { kind: 'loading' } : { kind: 'unavailable' };
}
