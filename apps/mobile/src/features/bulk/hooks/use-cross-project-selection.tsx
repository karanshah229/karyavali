import * as React from 'react';

import { usePinLookup, type ProjectDoc, type TaskDoc } from '@/data';
import { useMyRoles } from '@/data/members';
import { useTaskActions } from '@/features/board/components/task-actions';
import {
  blockerResolver,
  type useTaskCompletion,
} from '@/features/tasks/components/completion-gate';
import { useAuthStore } from '@/stores/auth';

import { selectionKey, useSelection } from '../selection';

import type { BulkBarProps } from '../components/bulk-bar';
import type { BulkTask } from '../data/bulk-write';

const NO_VISIBLE: ReadonlyMap<string, readonly TaskDoc[]> = new Map();

type Options = {
  /** Every task the screen shows, folded sections included, in order. */
  shown: readonly TaskDoc[];
  /** The ones with a row on screen (Shift-click). */
  rows: readonly TaskDoc[];
  /** Every task this phone has of these projects. */
  tasks: readonly TaskDoc[];
  /** `tasks` comes from this phone only (`ListState.fromCache`). */
  fromCache: boolean;
  projectsById: ReadonlyMap<string, ProjectDoc>;
  /** Projects seen only through their tasks: no role there. */
  taskOnly: ReadonlySet<string>;
  completion: ReturnType<typeof useTaskCompletion>;
  /**
   * The Calendar of My Tasks (KD-68): its menu has "Change due date" and, as there is no selecting
   * there, no "Select". `canEdit`: as an Owner or Member, not only because it is assigned to me.
   */
  onChangeDue?(task: TaskDoc, canEdit: boolean): void;
};

/**
 * Selecting in My Tasks and Search (KD-48), whose rows come from several projects: the selection,
 * what `BulkBar` needs, and the same right-click menu as List.
 */
export function useCrossProjectSelection({
  shown,
  rows,
  tasks,
  fromCache,
  projectsById,
  taskOnly,
  completion,
  onChangeDue,
}: Options) {
  const pid = useAuthStore((s) => s.pid);
  const shownKeys = React.useMemo(() => shown.map(selectionKey), [shown]);
  const rowKeys = React.useMemo(() => rows.map(selectionKey), [rows]);
  const byKey = React.useMemo(() => new Map(tasks.map((t) => [selectionKey(t), t])), [tasks]);
  const selection = useSelection(shownKeys, rowKeys, fromCache ? byKey : null);
  const { pins, tasks: pinned } = usePinLookup();

  // Roles are read once they are needed: selecting needs all of them, a menu only its own.
  const [asked, setAsked] = React.useState<ReadonlySet<string>>(new Set());
  const memberProjects = React.useMemo(
    () => [...projectsById.values()].filter((p) => !taskOnly.has(p.id)),
    [projectsById, taskOnly],
  );
  const roles = useMyRoles(
    React.useMemo(
      () =>
        selection.active
          ? memberProjects
          : memberProjects.filter((project) => asked.has(project.id)),
      [memberProjects, selection.active, asked],
    ),
    true,
  );
  // Until a role is known: Member, like most. A wrong guess is refused and said so.
  const roleOf = (projectId: string) =>
    taskOnly.has(projectId) ? null : (roles.get(projectId) ?? 'member');

  const mayEdit = (t: TaskDoc) => {
    const role = roleOf(t.projectId);
    return (role === 'owner' || role === 'member') && !projectsById.get(t.projectId)?.archived;
  };

  const itemOf = React.useCallback(
    (key: string): BulkTask | null => {
      const task = byKey.get(key);
      if (!task) return null;
      const project = projectsById.get(task.projectId) ?? null;
      const role = taskOnly.has(task.projectId) ? null : (roles.get(task.projectId) ?? 'member');
      return { task, project, role };
    },
    [byKey, projectsById, roles, taskOnly],
  );

  const memberIds = React.useMemo(() => new Set(memberProjects.map((p) => p.id)), [memberProjects]);
  const resolveBlocker = React.useMemo(
    () => blockerResolver(tasks, (id) => projectsById.get(id)),
    [tasks, projectsById],
  );
  const actions = useTaskActions({
    project: (t) => projectsById.get(t.projectId) ?? null,
    tasks,
    visible: NO_VISIBLE,
    pins,
    pinned,
    canEdit: mayEdit,
    manual: false,
    viewerId: pid,
    completion,
    resolveBlocker,
    myProjectIds: memberIds,
    onSelect: onChangeDue ? undefined : (t) => selection.start(selectionKey(t)),
    onChangeDue: onChangeDue && ((t) => onChangeDue(t, mayEdit(t))),
  });

  const { handle } = actions;
  const openMenu = (task: TaskDoc) => {
    setAsked((ids) => (ids.has(task.projectId) ? ids : new Set(ids).add(task.projectId)));
    handle(task, { kind: 'menu' });
  };

  const bar: Omit<BulkBarProps, 'filter' | 'className'> = {
    selection,
    itemOf,
    tasksIn: (projectId) => tasks.filter((t) => t.projectId === projectId),
    single: {
      complete: (t, onDone) => handle(t, { kind: 'complete' }, onDone),
      move: (t, columnId, onDone) => handle(t, { kind: 'move', columnId }, onDone),
    },
    menuFor: (t) => actions.menuFor(t, selection.stop),
  };
  return { selection, bar, openMenu, element: actions.element };
}
