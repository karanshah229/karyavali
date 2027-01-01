/**
 * WhatsApp templates in the app (F-4d ix, D11): the list a picker shows, the preview task and
 * small helpers. Pure; rendering and resolution live in packages/shared (shareTemplates.ts).
 */
import {
  builtinShareTemplates,
  DEFAULT_SHARE_TEMPLATE_ID,
  type ChecklistItem,
} from '@karyavali/shared';

import type { ShareTaskInfo } from '@/features/tasks/domain/whatsapp-message';
import { fmt, formatDayMonth, getLocale, plural } from '@/i18n';
import { WEB_ORIGIN } from '@/lib/env';

import { STS } from '../strings';

export type TemplateOption = { id: string; name: string; body: string; builtin: boolean };

/** Built-ins first (in their order, in the app language, D16), then mine (oldest first). */
export function templateOptions(
  own: readonly { id: string; name: string; body: string }[],
): TemplateOption[] {
  return [
    ...builtinShareTemplates(getLocale()).map((t) => ({
      id: t.id,
      name: t.name,
      body: t.body,
      builtin: true,
    })),
    ...own.map((t) => ({ id: t.id, name: t.name, body: t.body, builtin: false })),
  ];
}

/** The option with this id, else the default built-in (a deleted template). */
export function optionById(options: readonly TemplateOption[], id: string): TemplateOption {
  return (
    options.find((o) => o.id === id) ??
    options.find((o) => o.id === DEFAULT_SHARE_TEMPLATE_ID) ??
    (options[0] as TemplateOption)
  );
}

/** "2 of 5 done", or null without a checklist ({checklist}). */
export function checklistText(items: readonly Pick<ChecklistItem, 'done'>[] | undefined) {
  if (!items?.length) return null;
  return fmt(STS.checklistDone, { n: items.filter((i) => i.done).length, m: items.length });
}

/** Most subtasks a message names, and about how many characters they may take together. */
export const SUBTASKS_SHOWN = 10;
const SUBTASKS_LENGTH = 300;

/**
 * "Compare prices, Ask about the warranty", or null without open subtasks ({subtasks}, KD-98). One
 * line, like every other field. A long list ends in "… and 3 more", so nothing is left out
 * unsaid; `most` lowers the limit for a message that has to fit a link.
 */
export function subtasksText(titles: readonly string[] | undefined, most = SUBTASKS_SHOWN) {
  const all = (titles ?? []).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!all.length) return null;
  let shown = 0;
  let length = 0;
  for (const title of all.slice(0, most)) {
    length += title.length;
    if (shown > 0 && length > SUBTASKS_LENGTH) break;
    shown++;
  }
  const list = all.slice(0, shown).join(', ');
  const more = all.length - shown;
  return more > 0
    ? plural(more, { one: STS.moreSubtasksOne, other: STS.moreSubtasks }, { list })
    : list;
}

/** What the editor previews: the last task shared in this session, or an example task. */
export type PreviewTask = {
  info: ShareTaskInfo;
  greetingName: string;
  alsoAssigned: string[];
  deepLink: string;
  /** null = the example task. */
  taskTitle: string | null;
};

/** The example task, in the app language (read at call time, D16). */
export function samplePreview(): PreviewTask {
  const due = new Date(2025, 11, 5, 12).getTime(); // a Friday
  return {
    info: {
      title: STS.sample.title,
      shortId: STS.sample.id,
      projectName: STS.sample.project,
      dueText: formatDayMonth(due, due),
      priorityLabel: STS.sample.priority,
      statusName: STS.sample.status,
      description: STS.sample.notes,
      blockedBy: [],
      checklistText: STS.sample.checklist,
      subtasks: [STS.sample.subtasks],
    },
    greetingName: STS.sample.name,
    alsoAssigned: [STS.sample.assignees],
    deepLink: `${WEB_ORIGIN}/project/sample/task/sample`,
    taskTitle: null,
  };
}

let lastShared: PreviewTask | null = null;

/** Set by T11 when it opens, so the editor ("Edit templates") previews that task. */
export function setPreviewTask(task: PreviewTask | null): void {
  lastShared = task;
}

export function previewTask(): PreviewTask {
  return lastShared ?? samplePreview();
}
