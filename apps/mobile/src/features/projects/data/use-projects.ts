import { collection, onSnapshot, query, where } from '@react-native-firebase/firestore';
import * as React from 'react';

import { COL, type Project, type TimestampLike } from '@karyavali/shared';

import { db } from '@/lib/firebase';
import { useAuthStore } from '@/stores/auth';

export type ProjectItem = {
  id: string;
  name: string;
  key: string;
  color: string | null;
  personal: boolean;
  updatedAtMs: number | null;
};

export type ProjectsState = {
  projects: ProjectItem[];
  /** No answer yet from the cache or the server. */
  loading: boolean;
};

function millis(ts: TimestampLike | null | undefined): number | null {
  try {
    return ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null;
  } catch {
    return null;
  }
}

/** Personal first, then most recently updated (ux-spec J1). Archived projects are hidden. */
export function toProjectItems(docs: { id: string; data: Partial<Project> }[]): ProjectItem[] {
  return docs
    .filter((d) => !d.data.archived)
    .map((d) => ({
      id: d.id,
      name: d.data.name ?? '',
      key: d.data.key ?? '',
      color: d.data.color ?? null,
      personal: d.data.personal === true || d.id.startsWith('personal_'),
      updatedAtMs: millis(d.data.updatedAt),
    }))
    .sort((a, b) => {
      if (a.personal !== b.personal) return a.personal ? -1 : 1;
      return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
    });
}

/** Projects where I am a member (`memberIds array-contains pid`), live. */
export function useProjects(): ProjectsState {
  const pid = useAuthStore((s) => s.pid);
  const [state, setState] = React.useState<ProjectsState>({ projects: [], loading: true });

  React.useEffect(() => {
    if (!pid) return;
    return onSnapshot(
      query(collection(db(), COL.projects), where('memberIds', 'array-contains', pid)),
      (snap) => {
        setState({
          projects: toProjectItems(
            snap.docs.map((d) => ({ id: d.id, data: d.data() as Partial<Project> })),
          ),
          loading: false,
        });
      },
      () => setState((s) => ({ ...s, loading: false })),
    );
  }, [pid]);

  return state;
}
