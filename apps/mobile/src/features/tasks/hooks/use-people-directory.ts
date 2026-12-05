import * as React from 'react';

import { usePersonDirectory, type PersonInfo } from '@/features/members/hooks/use-person-directory';
import { useAuthStore } from '@/stores/auth';

import { CS } from '../collab-strings';

export type PersonView = PersonInfo & {
  /** "You" for the viewer, else `name`. */
  label: string;
  isYou: boolean;
};

export type PeopleDirectory = {
  person(personId: string): PersonView;
  /** `label` of a person ("You" for the viewer). */
  nameOf(personId: string): string;
};

/**
 * Adds "You" to a person (pure, exported for tests). The name itself, including the "Someone"
 * fallback, comes from `usePersonDirectory` so every screen shows the same name.
 */
export function withLabel(info: PersonInfo, viewerId: string | null): PersonView {
  const isYou = info.personId === viewerId;
  return { ...info, label: isYou ? CS.assignees.you : info.name, isYou };
}

/**
 * Names and avatars for the people a task screen shows (assignees, authors, mentions, History
 * actors), on top of mobile-people's L2 directory (`usePersonDirectory`), plus "You".
 */
export function usePeopleDirectory(personIds: readonly string[]): PeopleDirectory {
  const viewerId = useAuthStore((s) => s.pid);
  const directory = usePersonDirectory(personIds);
  return React.useMemo(
    () => ({
      person: (id: string) => withLabel(directory.get(id), viewerId),
      nameOf: (id: string) => withLabel(directory.get(id), viewerId).label,
    }),
    [directory, viewerId],
  );
}
