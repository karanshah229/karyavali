import type { DocState, ProjectDoc } from '@/data/types';

export type ProjectViewState =
  | { kind: 'ready'; project: ProjectDoc }
  | { kind: 'loading' }
  | { kind: 'stalled' }
  | { kind: 'unavailable' };

/**
 * What J3 shows (ux-spec J3, §9.6). The project comes from its own document listener, else from
 * the live projects list, which has a just-created project from the local write at once (even
 * while the document listener is still waiting or retrying). "Stalled" when the document listener
 * has had no answer for a while (`error: 'timeout'`: offline, or a busy phone); it keeps
 * listening, so the project still opens when it arrives. "Unavailable" only when neither source
 * has it and the document listener has finished (a server-confirmed miss, or retries exhausted).
 */
export function projectViewState(
  doc: Pick<DocState<ProjectDoc>, 'data' | 'loading'> &
    Partial<Pick<DocState<ProjectDoc>, 'error' | 'missing'>>,
  listed: ProjectDoc | null | undefined,
): ProjectViewState {
  const project = doc.data ?? listed ?? null;
  if (project) return { kind: 'ready', project };
  if (doc.loading) return { kind: 'loading' };
  return doc.error === 'timeout' && !doc.missing ? { kind: 'stalled' } : { kind: 'unavailable' };
}
