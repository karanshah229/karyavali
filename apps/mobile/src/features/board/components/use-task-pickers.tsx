import * as React from 'react';

import {
  createTag,
  fetchTask,
  orderAtEnd,
  placeLinkedTask,
  taskDueMs,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import {
  PeoplePicker,
  type PeoplePickerHandle,
  type PeoplePickerResult,
} from '@/features/members/components/people-picker';
import { resolvePeople } from '@/features/members/data/invites';
import type { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { DateSheet, type DateSheetHandle } from '@/features/tasks/components/date-sheet';
import { OptionMenu, type MenuHandle } from '@/features/tasks/components/option-menu';
import { PriorityMenu } from '@/features/tasks/components/priority-menu';
import { StatusMenu } from '@/features/tasks/components/status-controls';
import { TagSheet, type TagSheetHandle } from '@/features/tasks/components/tag-sheet';
import { assignPicked } from '@/features/tasks/data/assign-picked';
import * as actions from '@/features/tasks/data/task-actions';
import type { BlockerInfo } from '@/features/tasks/domain/collab-text';
import { fmt } from '@/i18n';

import { allowedColumnIds, typeName } from '../domain/linked';
import { LS } from '../m3-strings';
import { STATUS_ICON } from './meta-icons';

export type PickerKind = 'status' | 'due' | 'priority' | 'assignees' | 'tags';

/**
 * T4 / T5 / T6 / T7 / T10 opened from a view for any task (J14 cells, J15 "Change due date…").
 * Linked tasks get the placement menu (allowed statuses only) instead of T4.
 */
export function useTaskPickers({
  project,
  tasks,
  canEdit,
  isOwner,
  completion,
  resolveBlocker,
}: {
  project: ProjectDoc | null;
  tasks: readonly TaskDoc[];
  canEdit: boolean;
  isOwner: boolean;
  completion: ReturnType<typeof useTaskCompletion>;
  resolveBlocker(taskId: string): BlockerInfo | null;
}) {
  const [task, setTask] = React.useState<TaskDoc | null>(null);
  const statusMenu = React.useRef<MenuHandle>(null);
  const placeMenu = React.useRef<MenuHandle>(null);
  const priorityMenu = React.useRef<MenuHandle>(null);
  const dateSheet = React.useRef<DateSheetHandle>(null);
  const tagSheet = React.useRef<TagSheetHandle>(null);
  const people = React.useRef<PeoplePickerHandle>(null);
  const pendingOpen = React.useRef<PickerKind | null>(null);

  const present = React.useCallback(
    (t: TaskDoc, kind: PickerKind) => {
      if (!project) return;
      if (kind === 'status') (t.kind === 'mirror' ? placeMenu : statusMenu).current?.present();
      else if (kind === 'priority') priorityMenu.current?.present();
      else if (kind === 'tags') tagSheet.current?.present(t.tagIds ?? []);
      else if (kind === 'due') {
        dateSheet.current?.present({
          kind: 'due',
          valueMs: taskDueMs(t),
          hasTime: t.dueHasTime === true,
        });
      } else if (kind === 'assignees')
        people.current?.present({
          mode: 'assign',
          projectId: project.id,
          projectName: project.name,
          personal: project.personal,
          isOwner,
          initialIds: t.assigneeIds,
        });
    },
    [project, isOwner],
  );

  // Menus read `task` when rendered: open them after the state update lands.
  React.useEffect(() => {
    if (task && pendingOpen.current) {
      const kind = pendingOpen.current;
      pendingOpen.current = null;
      present(task, kind);
    }
  }, [task, present]);

  const open = React.useCallback((t: TaskDoc, kind: PickerKind) => {
    pendingOpen.current = kind;
    setTask({ ...t });
  }, []);

  const onPicked = (result: PeoplePickerResult) => {
    if (!task || result.mode !== 'assign') return;
    assignPicked(task, project?.memberIds ?? [], result, {
      setAssignees: actions.setAssignees,
      resolve: resolvePeople,
      latestTask: () => fetchTask(task.projectId, task.id),
    });
  };

  const allowed = task && project ? new Set(allowedColumnIds(project.columns, task) ?? []) : null;

  const element = (
    <>
      <StatusMenu
        ref={statusMenu}
        project={project}
        currentColumnId={task?.columnId ?? ''}
        onSelect={(columnId) =>
          project &&
          task &&
          completion.moveTo(project, task, columnId, {
            onlyOwnCompletion: !canEdit,
            resolveBlocker,
          })
        }
      />
      <OptionMenu
        ref={placeMenu}
        title={fmt(LS.linked.followsType, {
          type: typeName(task?.snapshot?.statusCategory ?? 'open'),
        })}
        sections={[
          {
            options: (project?.columns ?? [])
              .filter((c) => allowed?.has(c.id))
              .map((c) => ({
                key: c.id,
                label: c.name,
                icon: STATUS_ICON[c.category],
                checked: c.id === task?.columnId,
              })),
          },
        ]}
        onSelect={(columnId) => {
          if (!project || !task || columnId === task.columnId) return;
          placeLinkedTask(
            project,
            task,
            columnId,
            orderAtEnd(tasks.filter((t) => t.columnId === columnId)),
          );
        }}
      />
      <PriorityMenu
        ref={priorityMenu}
        value={task?.priority ?? null}
        onSelect={(p) => task && actions.setPriority(task, p)}
      />
      <DateSheet
        ref={dateSheet}
        onApply={(kind, valueMs, hasTime) =>
          task && actions.setDate(task, kind, valueMs, hasTime, taskDueMs(task))
        }
      />
      {project ? (
        <TagSheet
          ref={tagSheet}
          tags={project.tags}
          canCreate={canEdit}
          onCreate={(name, color) => createTag(project, { name, color })}
          onApply={(ids) => task && actions.setTags(task, project, ids)}
        />
      ) : null}
      {canEdit ? <PeoplePicker ref={people} onDone={onPicked} /> : null}
    </>
  );

  return { open, element };
}
