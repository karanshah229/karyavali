import * as React from 'react';

import { useWriteErrors } from '@/data';
import type { ProjectDoc } from '@/data/types';
import type { CardContext } from '@/features/board/domain/card';
import type { PeopleDirectory } from '@/features/tasks/hooks/use-people-directory';

/** Subtask numbers come from the task itself: only my own subtasks are known here. */
const NO_CHILDREN: CardContext['children'] = new Map();

/** What a card needs that is not in its task or project. The same object until something changes. */
export type CardExtras = {
  pinned: ReadonlySet<string>;
  failed: ReadonlySet<string>;
  directory: PeopleDirectory;
  nowMs: number;
};

export function useCardExtras({ pinned, directory, nowMs }: Omit<CardExtras, 'failed'>) {
  const errors = useWriteErrors((s) => s.errors);
  return React.useMemo<CardExtras>(
    () => ({
      pinned,
      directory,
      nowMs,
      failed: new Set(errors.flatMap((e) => (e.taskId ? [e.taskId] : []))),
    }),
    [pinned, directory, nowMs, errors],
  );
}

/** The context of one project's cards; null while this phone doesn't know the project. */
export function cardContext(project: ProjectDoc | null, extras: CardExtras): CardContext {
  return {
    projectKey: project?.key ?? '',
    approval: project ?? undefined,
    columns: project?.columns ?? [],
    tags: project?.tags ?? {},
    children: NO_CHILDREN,
    pinned: extras.pinned,
    failed: extras.failed,
    nowMs: extras.nowMs,
    person: (id) => {
      const p = extras.directory.person(id);
      return { name: p.name, avatarUrl: p.avatarUrl, dormant: p.dormant };
    },
  };
}
