import type { ListState, ProjectDoc } from '@/data/types';

/**
 * The project a new task outside a project starts in (KD-101). `id` null is Personal: nothing is
 * chosen, or tasks can't be added in the chosen project now. While `loading`, nothing may be
 * written yet: it could land in the wrong project.
 */
export type DefaultProject = {
  id: string | null;
  loading: boolean;
};

export const UNKNOWN_DEFAULT: DefaultProject = { id: null, loading: true };
const PERSONAL: DefaultProject = { id: null, loading: false };

export function resolveDefaultProject(input: {
  prefsLoading: boolean;
  /** As saved with the account. */
  chosenId: string | null;
  projects: Pick<ListState<ProjectDoc>, 'data' | 'loading' | 'unconfirmed' | 'answered' | 'error'>;
  /** My rights in the chosen project. */
  role: { canAdd: boolean; loading: boolean };
  online: boolean;
  /** Waited long enough: what is not known by now counts as Personal. */
  gaveUp: boolean;
}): DefaultProject {
  const { chosenId, projects, role } = input;
  const unknown = input.gaveUp ? PERSONAL : UNKNOWN_DEFAULT;
  if (input.prefsLoading) return unknown;
  if (!chosenId) return PERSONAL;
  const project = projects.data.find((p) => p.id === chosenId);
  if (!project) {
    // What is stored here may be older than the choice, made on another device: ask the server.
    const mayCome =
      projects.loading ||
      projects.unconfirmed ||
      (input.online && !projects.answered && !projects.error);
    return mayCome ? unknown : PERSONAL;
  }
  if (project.archived) return PERSONAL;
  if (role.loading) return unknown;
  return role.canAdd ? { id: chosenId, loading: false } : PERSONAL;
}
