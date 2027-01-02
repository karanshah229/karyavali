import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

import { toast } from '@/components/ui/toast';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { myTasksStrings } from '@/features/my-tasks/strings';
import { APS } from '@/features/tasks/approval-strings';
import { useTaskCompletion } from '@/features/tasks/components/completion-gate';
import { SendBackSheet } from '@/features/tasks/components/send-back-sheet';
import * as actions from '@/features/tasks/data/task-actions';
import { useStableCallback } from '@/hooks/use-stable-callback';

import { IS } from '../strings';

import type { InboxEntry } from '../domain/inbox-view';

/** A decided row leaves at once and the next one takes its place: a double tap must not decide that too. */
const DOUBLE_TAP_MS = 600;

type Input = {
  /** The tasks that wait for my approval now, by id. */
  waiting: ReadonlyMap<string, TaskDoc>;
  projects: ReadonlyMap<string, ProjectDoc>;
  /** The decision was written (not on Cancel). */
  onDecided(row: InboxEntry): void;
  /** Somebody else has decided it; the row stays, without its buttons. */
  onTooLate(row: InboxEntry): void;
};

/**
 * "Approve" and "Send back" in an Inbox row (KD-104 slice 4), with the questions, checks and writes
 * of the task page. The task is looked up when it is tapped and again when the reason is sent:
 * somebody else can have decided meanwhile, and approving a done task would open it again.
 */
export function useDecide({ waiting, projects, onDecided, onTooLate }: Input) {
  const completion = useTaskCompletion();
  const [returning, setReturning] = React.useState<InboxEntry | null>(null);
  const lastTap = React.useRef(0);

  const taskOf = (row: InboxEntry): TaskDoc | null => {
    const task = waiting.get(row.taskId ?? '') ?? null;
    if (!task) {
      toast(IS.notWaiting);
      onTooLate(row);
    }
    return task;
  };
  const isDoubleTap = () => {
    const now = Date.now();
    const again = now - lastTap.current < DOUBLE_TAP_MS;
    if (!again) lastTap.current = now;
    return again;
  };

  const approve = useStableCallback((row: InboxEntry) => {
    if (isDoubleTap()) return;
    const task = taskOf(row);
    const project = task && projects.get(task.projectId);
    if (!project) return;
    completion.toggle(project, task, {
      onDone: () => {
        AccessibilityInfo.announceForAccessibility(myTasksStrings.completedAnnouncement);
        onDecided(row);
      },
    });
  });
  const sendBack = useStableCallback((row: InboxEntry) => {
    if (!isDoubleTap() && taskOf(row)) setReturning(row);
  });

  const element = (
    <>
      <SendBackSheet
        open={returning !== null}
        onClose={() => setReturning(null)}
        onSend={(reason) => {
          const task = returning && taskOf(returning);
          if (!task) return;
          lastTap.current = Date.now();
          actions.sendBack(task, reason);
          AccessibilityInfo.announceForAccessibility(APS.sentBackYou);
          onDecided(returning);
        }}
      />
      {completion.element}
    </>
  );
  return { approve, sendBack, element };
}
