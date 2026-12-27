import * as Haptics from 'expo-haptics';
import * as React from 'react';
import { View } from 'react-native';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { runAfterSheetsClose } from '@/components/ui/sheet-queue';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { APS } from '../approval-strings';
import { CS } from '../collab-strings';
import * as actions from '../data/task-actions';
import { blockedBody, notDoneLine, type BlockerInfo } from '../domain/collab-text';
import {
  circleIntent,
  completionGate,
  moveToDoneIntent,
  movesTask,
  needsConfirm,
  type CircleIntent,
  type CompletionGate,
} from '../domain/completion-flow';
import { columnOf, taskShortId } from '../domain/task-view';
import { usePeopleDirectory } from '../hooks/use-people-directory';

export type GateRequest = {
  task: TaskDoc;
  action: CircleIntent | { kind: 'move-to-done' };
  /** Blocker id → what this phone knows about it (null = can't see it). */
  resolveBlocker?: (taskId: string) => BlockerInfo | null;
  onConfirm(): void;
  /** "Cancel": a drag springs back, the circle stays empty. */
  onCancel?(): void;
};

type Pending = GateRequest & { gate: CompletionGate };

/**
 * The one alert before completing (12.8 T13 merged with 12.4.2 "Complete for everyone?"): when
 * the task is Blocked the T13 alert shows, with the Everyone line added when that applies; else
 * "Complete for everyone?". No alert needed: the write runs at once.
 */
export function useCompletionGate(): {
  guard(request: GateRequest): void;
  element: React.ReactElement;
} {
  const pid = useAuthStore((s) => s.pid);
  const [pending, setPendingState] = React.useState<Pending | null>(null);
  // The dialog may report "closed" right after an action press: settle each request once.
  const current = React.useRef<Pending | null>(null);
  const setPending = (p: Pending | null) => {
    current.current = p;
    setPendingState(p);
  };
  const directory = usePeopleDirectory(pending?.gate.notDoneIds ?? []);

  const guard = React.useCallback(
    (request: GateRequest) => {
      const gate = completionGate(request.task, pid, request.action);
      if (!needsConfirm(gate)) {
        request.onConfirm();
        return;
      }
      void Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Warning);
      // Picked in a menu that is still closing, the alert would be hidden under it.
      runAfterSheetsClose(() => {
        current.current = { ...request, gate };
        setPendingState(current.current);
      });
    },
    [pid],
  );

  let title = '';
  let body = '';
  let blocked = false;
  if (pending) {
    blocked = pending.gate.blocked;
    const line = notDoneLine(pending.gate.notDoneIds.map((id) => directory.person(id).name));
    if (blocked) {
      const ids = pending.task.openBlockerIds ?? [];
      const count = Math.max(ids.length, pending.task.openBlockerCount ?? 0, 1);
      const infos: (BlockerInfo | null)[] = Array.from({ length: count }, (_, i) => {
        const id = ids[i];
        return id ? (pending.resolveBlocker?.(id) ?? null) : null;
      });
      title = CS.blocked.title;
      body = [blockedBody(pending.task.title, infos), line].filter(Boolean).join('\n\n');
    } else {
      title = CS.everyone.title;
      body = line ?? '';
    }
  }

  const close = () => {
    const p = current.current;
    setPending(null);
    p?.onCancel?.();
  };

  const confirm = () => {
    const p = current.current;
    setPending(null);
    p?.onConfirm();
  };

  const element = (
    <AlertDialog open={pending !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <View testID={blocked ? TestIds.completeBlocked.dialog : undefined}>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            {body ? <AlertDialogDescription>{body}</AlertDialogDescription> : null}
          </AlertDialogHeader>
        </View>
        <AlertDialogFooter>
          <AlertDialogCancel
            testID={
              blocked ? TestIds.completeBlocked.cancel : TestIds.taskCollab.completeEveryoneCancel
            }
            onPress={close}
          >
            <Text>{blocked ? CS.blocked.cancel : CS.everyone.cancel}</Text>
          </AlertDialogCancel>
          <AlertDialogAction
            testID={
              blocked ? TestIds.completeBlocked.confirm : TestIds.taskCollab.completeEveryoneConfirm
            }
            onPress={confirm}
          >
            <Text>{blocked ? CS.blocked.confirm : CS.everyone.confirm}</Text>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { guard, element };
}

type CompletionOpts = {
  /** Task-only assignee: only my completion entry changes. */
  onlyOwnCompletion?: boolean;
  /** Tasks in the status the task lands in (order key). */
  targetTasks?: readonly Pick<TaskDoc, 'order'>[];
  resolveBlocker?: (taskId: string) => BlockerInfo | null;
  /**
   * The write was made (not on Cancel). `moved`: it completed or reopened the task; false when only
   * my part changed, also when that asks the approver (KD-94).
   */
  onDone?: (moved: boolean) => void;
};

type ApproverNotice = { template: string; approverId: string };
/** Time for the approver's name to arrive. */
const NOTICE_DELAY_MS = 300;

/** KD-94: "Ravi has been asked to approve.", where the screen itself may not show it. */
function useApproverNotice(): (notice: ApproverNotice) => void {
  const [notice, setNotice] = React.useState<ApproverNotice | null>(null);
  const directory = usePeopleDirectory(notice ? [notice.approverId] : []);
  const latest = React.useRef(directory);
  React.useEffect(() => {
    latest.current = directory;
  }, [directory]);
  React.useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      toast(fmt(notice.template, { name: latest.current.person(notice.approverId).name }));
      setNotice(null);
    }, NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  return setNotice;
}

/**
 * Every completing path in one place (circle, per-person line, status pill, Move to, drag): it
 * works out what the action means, shows the one alert when needed, then writes.
 */
export function useTaskCompletion() {
  const pid = useAuthStore((s) => s.pid);
  const { guard, element } = useCompletionGate();
  const notify = useApproverNotice();

  /** Asks first when needed, then writes what `intent` means (KD-94: and says who is asked). */
  const run = React.useCallback(
    (project: ProjectDoc, task: TaskDoc, intent: CircleIntent, opts: CompletionOpts) => {
      if (intent.kind === 'approver-only') {
        notify({ template: intent.waiting ? APS.waits : APS.only, approverId: intent.approverId });
        return;
      }
      guard({
        task,
        action: intent,
        resolveBlocker: opts.resolveBlocker,
        onConfirm: () => {
          actions.applyCircleIntent(
            project,
            task,
            intent,
            opts.onlyOwnCompletion,
            opts.targetTasks,
          );
          if (intent.kind === 'ask' && intent.completes)
            notify({ template: APS.asked, approverId: intent.approverId });
          opts.onDone?.(movesTask(intent));
        },
      });
    },
    [guard, notify],
  );

  const toggle = React.useCallback(
    (project: ProjectDoc, task: TaskDoc, opts: CompletionOpts = {}) =>
      run(project, task, circleIntent(task, pid, project), opts),
    [run, pid],
  );

  /** "Mark done" / "Mark not done" on my line (Everyone completes). */
  const markPart = React.useCallback(
    (project: ProjectDoc, task: TaskDoc, done: boolean, opts: CompletionOpts = {}) => {
      const intent = circleIntent(task, pid, project);
      const action: CircleIntent = done
        ? intent.kind === 'part-done' || intent.kind === 'ask'
          ? intent
          : { kind: 'part-done', completes: false }
        : { kind: 'part-undone' };
      run(project, task, action, { ...opts, onDone: undefined });
    },
    [run, pid],
  );

  /**
   * Move to a status. Into a Done status it may ask first; `write` replaces the default write
   * (drag drops pass their own order). `onCancel`: the card springs back.
   */
  const moveTo = React.useCallback(
    (
      project: ProjectDoc,
      task: TaskDoc,
      columnId: string,
      opts: CompletionOpts & { write?: () => void; onCancel?: () => void } = {},
    ) => {
      const write =
        opts.write ??
        (() =>
          actions.changeStatus(project, task, columnId, opts.onlyOwnCompletion, opts.targetTasks));
      const col = project.columns.find((c) => c.id === columnId);
      if (!col || col.category !== 'done' || task.statusCategory === 'done') {
        write();
        return;
      }
      const intent = moveToDoneIntent(task, pid, project);
      if (intent) {
        // The card goes back to its place: its Status does not change.
        opts.onCancel?.();
        run(project, task, intent, opts);
        return;
      }
      guard({
        task,
        action: { kind: 'move-to-done' },
        resolveBlocker: opts.resolveBlocker,
        onConfirm: write,
        onCancel: opts.onCancel,
      });
    },
    [guard, run, pid],
  );

  return { toggle, markPart, moveTo, element };
}

/** Blocker lookup over tasks this phone has (board tasks, search corpus, relation targets). */
export function blockerResolver(
  tasks: readonly TaskDoc[],
  projectOf: (projectId: string) => Pick<ProjectDoc, 'key' | 'columns'> | null | undefined,
): (taskId: string) => BlockerInfo | null {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return (taskId) => {
    const t = byId.get(taskId);
    if (!t) return null;
    const project = projectOf(t.projectId);
    return {
      title: t.title,
      shortId: taskShortId(t, project ?? null),
      statusName: columnOf(project ?? null, t.columnId)?.name ?? null,
    };
  };
}
