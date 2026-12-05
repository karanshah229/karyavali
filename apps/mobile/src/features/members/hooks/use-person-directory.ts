import * as React from 'react';

import { usePublicPeople } from '@/data/people';
import { usePeopleRows } from '@/features/contacts/hooks/use-people';
import { useAuthStore } from '@/stores/auth';

import { buildDirectory, type ContactHit, type PersonDirectory } from '../domain/directory';
import { MS } from '../strings';

export type { PersonDirectory, PersonInfo } from '../domain/directory';

/**
 * Names, avatars and dormant state for people by personId (L2), live. A person with no name yet
 * reads "Someone" everywhere (History, mentions, Members, facepiles), one fallback for all. Keeps peoplePublic
 * listeners for `personIds` while mounted. Used by J12, the facepiles, T10 and (mobile-task) T3.
 */
export function usePersonDirectory(personIds: readonly string[]): PersonDirectory {
  const publicPeople = usePublicPeople(personIds);
  const rows = usePeopleRows();
  const pid = useAuthStore((s) => s.pid);
  const ownName = useAuthStore((s) => s.profile?.displayName ?? null);
  const ownAvatar = useAuthStore((s) => s.profile?.avatarUrl ?? null);
  const contactsByPerson = React.useMemo(() => {
    const map = new Map<string, ContactHit>();
    for (const r of rows) {
      const id = r.match?.personId;
      if (id && !map.has(id)) map.set(id, { localName: r.localName, phoneE164: r.phoneE164 });
    }
    return map;
  }, [rows]);
  return React.useMemo(
    () =>
      buildDirectory({
        contactsByPerson,
        publicPeople,
        viewer: { personId: pid, name: ownName, avatarUrl: ownAvatar },
        fallbackName: MS.history.someone,
      }),
    [contactsByPerson, publicPeople, pid, ownName, ownAvatar],
  );
}
