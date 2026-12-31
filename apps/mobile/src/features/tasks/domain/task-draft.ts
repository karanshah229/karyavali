/**
 * New task as a draft (D7/D8, F-4d i–ii). The new-task screen is T3 with nothing written yet:
 * the fields below are kept in memory and become one `createTask` write once the title is set and
 * the user pauses or leaves the title (or the screen). Pure helpers, no Firebase.
 */
import {
  defaultAssigneeFor,
  firstColumnOf,
  projectPermissions,
  sortColumns,
  type Role,
  type Column,
  type CompletionMode,
  type Priority,
} from '@karyavali/shared';

import { localDayKey } from '@/data/dates';
import type { NewTaskFields } from '@/data/mutations';
import type { ProjectDoc, TaskDoc } from '@/data/types';

import type { AssignPickedResult } from '../data/assign-picked';
import type { NewTaskContext } from '../new-task';

export type TaskDraftFields = {
  /** null = the Default project (KD-101), or Personal. */
  projectId: string | null;
  /** null = the project's first Not started status. */
  columnId: string | null;
  dueMs: number | null;
  dueHasTime: boolean;
  priority: Priority | null;
  tagIds: string[];
  description: string;
  completionMode: CompletionMode | null;
  /** T10 result picked before the task exists; applied right after it is created. */
  assignees: AssignPickedResult | null;
};

export function initialDraft(context: NewTaskContext): TaskDraftFields {
  return {
    projectId: context.projectId ?? null,
    columnId: context.projectId ? (context.columnId ?? null) : null,
    dueMs: context.dueMs ?? null,
    dueHasTime: false,
    priority: null,
    tagIds: [],
    description: '',
    completionMode: null,
    assignees: null,
  };
}

/** The draft's status: the chosen one when it is in the project, else the first Not started. */
export function draftColumn(project: ProjectDoc, columnId: string | null): Column | undefined {
  return (
    project.columns.find((c) => c.id === columnId) ??
    firstColumnOf(project.columns, 'open') ??
    sortColumns(project.columns)[0]
  );
}

/** Another project picked in the draft: its own statuses and tags, so both start over. */
export function withProject(fields: TaskDraftFields, projectId: string): TaskDraftFields {
  if (projectId === fields.projectId) return fields;
  return { ...fields, projectId, columnId: null, tagIds: [] };
}

/** Owners and Members add tasks; Viewers (and unknown roles) don't (12.1). */
export function canAddTasks(
  project: Pick<ProjectDoc, 'archived' | 'personal'> | null | undefined,
  role: Role | null | undefined,
): boolean {
  return (
    !!project &&
    !project.archived &&
    projectPermissions(role, { personal: project.personal === true }).editTasks
  );
}

/**
 * Projects the draft's Project menu offers: live ones where you can add tasks (`editable`, from
 * each project's role), plus the current one so its check shows.
 */
export function draftProjectChoices(
  projects: readonly ProjectDoc[],
  editable: Readonly<Record<string, boolean>>,
  currentId: string,
): ProjectDoc[] {
  return projects.filter((p) => p.id === currentId || (!p.archived && editable[p.id] === true));
}

/**
 * What the Project menu says besides its choices: 'loading' until the list and every project's
 * role have answered, 'none' when there is no other project to add tasks to (KD-2).
 */
export function draftProjectsNote(
  projects: { data: readonly ProjectDoc[]; loading: boolean },
  editable: Readonly<Record<string, boolean>>,
  currentId: string,
): 'loading' | 'none' | null {
  const others = projects.data.filter((p) => p.id !== currentId && !p.archived);
  if (others.some((p) => editable[p.id] === true)) return null;
  return projects.loading || others.some((p) => editable[p.id] === undefined) ? 'loading' : 'none';
}

/**
 * KD-41: the project's Default assignee while nothing has been picked in the draft (a pick,
 * even of no one, replaces it). Follows the Project row: another project, its own default.
 */
export function draftDefaultAssignee(
  fields: TaskDraftFields,
  project: Pick<ProjectDoc, 'memberIds' | 'defaultAssignee'>,
  pid: string,
): string | null {
  return fields.assignees ? null : defaultAssigneeFor(project, pid);
}

/**
 * People with a personId are shown at once; numbers not on Karyavali yet show after creation.
 * Nothing picked: the project's Default assignee (KD-41).
 */
export function draftAssigneeIds(
  fields: TaskDraftFields,
  project: Pick<ProjectDoc, 'memberIds' | 'defaultAssignee'>,
  pid: string,
): string[] {
  if (!fields.assignees) {
    const id = draftDefaultAssignee(fields, project, pid);
    return id ? [id] : [];
  }
  return fields.assignees.selected
    .filter((p) => !!p.personId && !!p.state)
    .map((p) => p.personId as string);
}

const at = (ms: number) => ({ toMillis: () => ms });

/**
 * The draft as a TaskDoc, so T3 can render it. `id` is '' until the task is created (no listener
 * subscribes to an empty id), then the new task's id until its own snapshot arrives.
 */
export function draftTask(input: {
  fields: TaskDraftFields;
  project: ProjectDoc;
  column: Column | undefined;
  pid: string;
  id: string;
  title: string;
  nowMs: number;
}): TaskDoc {
  const { fields, project, column, pid, id, title, nowMs } = input;
  const assigneeIds = draftAssigneeIds(fields, project, pid);
  const due = fields.dueMs;
  return {
    id,
    projectId: project.id,
    kind: 'task',
    number: null,
    title,
    description: fields.description,
    columnId: column?.id ?? '',
    statusCategory: column?.category ?? 'open',
    order: '',
    priority: fields.priority,
    tagIds: fields.tagIds.filter((t) => t in project.tags),
    assigneeIds,
    responsibleIds: assigneeIds.length ? assigneeIds : [pid],
    completion: {
      mode: fields.completionMode ?? project.defaultCompletionMode ?? 'any',
      doneBy: {},
    },
    creatorId: pid,
    dueAt: due == null ? null : at(due),
    dueHasTime: due != null && fields.dueHasTime,
    dueDate: due == null || fields.dueHasTime ? null : localDayKey(due),
    startAt: null,
    parentId: null,
    ancestorIds: [],
    checklist: [],
    archived: false,
    deletedAt: null,
    createdAt: at(nowMs),
    updatedAt: at(nowMs),
    lastModifiedBy: pid,
    pending: true,
    fromCache: true,
  } as TaskDoc;
}

/** The one `createTask` write for the draft (assignees follow through `assignPicked`). */
export function draftCreateInput(input: {
  fields: TaskDraftFields;
  project: ProjectDoc;
  column: Column;
  title: string;
  order: string;
}): NewTaskFields {
  const { fields, project, column, title, order } = input;
  const description = fields.description.trim();
  return {
    project,
    title: title.trim(),
    columnId: column.id,
    order,
    ...(description ? { description: fields.description } : {}),
    priority: fields.priority,
    tagIds: fields.tagIds.filter((t) => t in project.tags),
    dueAt: fields.dueMs,
    dueHasTime: fields.dueMs != null && fields.dueHasTime,
    ...(fields.completionMode ? { completionMode: fields.completionMode } : {}),
  };
}
