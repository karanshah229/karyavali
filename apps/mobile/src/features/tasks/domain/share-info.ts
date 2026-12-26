import type { ProjectDoc, TaskDoc } from '@/data/types';
import { checklistText } from '@/features/share-templates/domain/templates';

import { formatDate } from './dates';
import { columnOf, dueMs, taskShortId } from './task-view';
import { priorityLabel } from '../components/meta';

import type { ShareRecipient, ShareTaskInfo } from './whatsapp-message';

/** "Fri 5 Dec", "Today 9:00"… or null, as messages and T3 show it. */
export function dueTextOf(task: TaskDoc, nowMs: number): string | null {
  const due = dueMs(task);
  return due == null ? null : formatDate(due, nowMs, task.dueHasTime === true);
}

/** What the T11 message says about a task; `blockedBy` is filled in when the sheet opens. */
export function shareInfoOf(
  task: TaskDoc,
  project: ProjectDoc | null | undefined,
  nowMs: number,
): ShareTaskInfo {
  return {
    title: task.title,
    shortId: taskShortId(task, project),
    projectName: project?.name ?? null,
    dueText: dueTextOf(task, nowMs),
    priorityLabel: task.priority ? priorityLabel(task.priority) : null,
    statusName: columnOf(project, task.columnId)?.name ?? null,
    description: task.description ?? null,
    blockedBy: [],
    checklistText: checklistText(task.checklist),
  };
}

type Person = { name: string; phoneE164: string | null; dormant: boolean };

/** People as T11 lists them, with the viewer's names and numbers. */
export function shareRecipientsOf(
  personIds: readonly string[],
  personOf: (personId: string) => Person,
): ShareRecipient[] {
  return personIds.map((personId) => {
    const { name, phoneE164, dormant } = personOf(personId);
    return { personId, name, phoneE164, dormant };
  });
}
