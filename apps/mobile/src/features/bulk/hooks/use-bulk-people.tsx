import * as React from 'react';

import { COL, countAssignees, planBulk, type BulkAction } from '@karyavali/shared';

import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import { fetchTask, newId } from '@/data';
import { isNetworkError, runMemberCall } from '@/data/member-ops';
import {
  PeoplePicker,
  type PeoplePickerHandle,
  type PeoplePickerOptions,
  type PeoplePickerResult,
} from '@/features/members/components/people-picker';
import { resolvePeople, shareInvite } from '@/features/members/data/invites';
import type { PickedPerson } from '@/features/members/domain/picker';
import { CS } from '@/features/tasks/collab-strings';
import { assignPicked } from '@/features/tasks/data/assign-picked';
import * as taskActions from '@/features/tasks/data/task-actions';
import { fmt, plural } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { UnassignSheet, type AssignedPerson } from '../components/unassign-sheet';
import { readTasksAgain, startBulkChange, type BulkTask } from '../data/bulk-write';
import { BKS } from '../strings';

import type { RunOptions, useBulkRun } from './use-bulk-run';

type Options = {
  run: ReturnType<typeof useBulkRun>['run'];
  /** Stops selecting. */
  stop(): void;
};

/** The share sheet, once for everyone picked who is not on Karyavali yet. */
const invite = (items: readonly BulkTask[]) => () =>
  void shareInvite(
    items.length === 1 ? { kind: 'task', task: items[0]?.task.title ?? '' } : { kind: 'general' },
  );

/**
 * People picked by number who are not on Karyavali yet: they are added, as one more change, once
 * the server knows their numbers, as for one task. Offline that waits for a connection. The tasks
 * are read again first.
 */
function assignLater(people: readonly PickedPerson[], items: readonly BulkTask[]): void {
  const first = items[0]?.task;
  if (!first) return;
  const name = people.map((p) => p.name).join(', ');
  runMemberCall(
    {
      key: `assign-many:${newId(COL.projects)}`,
      projectId: first.projectId,
      personId: people.map((p) => p.key).join(','),
      name,
      // No task or member row shows it: a failure is said in a message.
      taskId: 'several-tasks',
    },
    async () => {
      try {
        const personIds = (await resolvePeople(people)).map((p) => p.personId);
        const pid = useAuthStore.getState().pid;
        if (personIds.length === 0 || !pid) return;
        const now = await readTasksAgain('assign', items);
        const plan = planBulk('assign', now, { pid, personIds });
        startBulkChange({
          action: 'assign',
          personIds,
          items: plan.change,
          skipped: plan.skipped.length,
          tasksIn: () => [],
          onInvite: invite(plan.change),
        });
      } catch (error) {
        if (!isNetworkError(error)) toast(fmt(BKS.assignFailed, { name }));
        throw error;
      }
    },
  );
}

/** Choosing people for the ticked tasks (KD-59): Assign, Unassign, and Unassign me on one task. */
export function useBulkPeople({ run, stop }: Options) {
  const pid = useAuthStore((s) => s.pid);
  const picker = React.useRef<PeoplePickerHandle>(null);
  const target = React.useRef<{ items: readonly BulkTask[]; one: boolean }>(undefined);
  const [removing, setRemoving] = React.useState<{
    items: readonly BulkTask[];
    people: AssignedPerson[];
  }>();
  const [removeOpen, setRemoveOpen] = React.useState(false);
  const { confirm, element } = useConfirm();

  /** The project whose people are listed first; none when the tasks are from several. */
  const optionsFor = (items: readonly BulkTask[]): PeoplePickerOptions => {
    const [first] = items;
    const project = items.every((i) => i.task.projectId === first?.task.projectId)
      ? (first?.project ?? null)
      : null;
    return {
      mode: 'assign',
      projectId: project?.id ?? '',
      projectName: project?.name ?? '',
      personal: project?.personal ?? true,
      isOwner: false,
      cardMemberIds: project && first?.role === null ? project.memberIds : undefined,
    };
  };

  const pickForOne = (item: BulkTask) => {
    target.current = { items: [item], one: true };
    picker.current?.present({
      ...optionsFor([item]),
      isOwner: item.role === 'owner',
      initialIds: item.task.assigneeIds,
    });
  };

  const pick = (items: readonly BulkTask[]) => {
    const { change } = planBulk('assign', items, { pid: pid ?? '' });
    target.current = { items, one: false };
    picker.current?.present({
      ...optionsFor(items),
      addingNote: plural(change.length, {
        one: BKS.assignNoteOne,
        other: BKS.assignNote,
      }),
    });
  };

  const onPicked = (result: PeoplePickerResult) => {
    if (!target.current || result.mode !== 'assign') return;
    const { items, one } = target.current;
    if (one) {
      const { task, project } = items[0] as BulkTask;
      assignPicked(task, project?.memberIds ?? [], result, {
        setAssignees: taskActions.setAssignees,
        resolve: resolvePeople,
        latestTask: () => fetchTask(task.projectId, task.id),
      });
      runAfterSheetsClose(stop);
      return;
    }
    const known = result.selected.flatMap((p) => (p.personId && p.state ? [p.personId] : []));
    const later = result.selected.filter((p) => !(p.personId && p.state) && p.phoneE164);
    const afterwards = (tasks: readonly BulkTask[]) => assignLater(later, tasks);
    // Its question, if any, comes once the sheet is gone.
    const dormant = result.selected.some((p) => p.state === 'dormant');
    ask('assign', items, known, {
      afterwards: later.length > 0 ? afterwards : undefined,
      onInvite: dormant && later.length === 0 ? invite(items) : undefined,
    });
  };

  const ask = (
    action: BulkAction,
    items: readonly BulkTask[],
    personIds: readonly string[],
    more: Pick<RunOptions, 'afterwards' | 'onInvite'> = {},
  ) => runAfterSheetsClose(() => run(action, items, { personIds, ...more }));

  const pickToRemove = (items: readonly BulkTask[]) => {
    const { change } = planBulk('unassign', items, { pid: pid ?? '' });
    setRemoving({ items, people: countAssignees(change.map((i) => i.task)) });
    setRemoveOpen(true);
  };

  const leaveOne = ({ task, role }: BulkTask) =>
    confirm({
      title: CS.unassign.title,
      description: role === null ? CS.unassign.taskOnly : CS.unassign.member,
      confirmLabel: CS.unassign.confirm,
      cancelLabel: CS.unassign.cancel,
      destructive: false,
      confirmTestID: TestIds.bulk.confirm,
      cancelTestID: TestIds.bulk.confirmCancel,
      onConfirm: () => {
        taskActions.unassignMe(task);
        stop();
      },
    });

  return {
    pick,
    pickForOne,
    pickToRemove,
    leaveOne,
    element: (
      <>
        <PeoplePicker ref={picker} onDone={onPicked} />
        {removing ? (
          <UnassignSheet
            open={removeOpen}
            people={removing.people}
            total={removing.items.length}
            onClose={() => setRemoveOpen(false)}
            onDone={(personIds) => {
              setRemoveOpen(false);
              ask('unassign', removing.items, personIds);
            }}
          />
        ) : null}
        {element}
      </>
    ),
  };
}
