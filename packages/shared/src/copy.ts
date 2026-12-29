/**
 * Make a copy (M3: C12, C5; ux-spec 12A.8 T16, E51, A56, A57, A70). Works
 * offline: the app writes the copy (and its subtasks) in one batch.
 *
 *   const { root, subtasks } = buildTaskCopy({...});
 *   batch.set(doc(db, paths.task(target, root.id)), root.task);
 *   for (const s of subtasks) batch.set(doc(db, paths.task(target, s.id)), s.task);
 *
 * The copy carries `copyOf {projectId, taskId}` (rules: the original must be
 * readable by the caller). On sync onTaskWrite writes the Clones pair
 * (`clones` on the copy, `cloned_by` on the original; clients can't create
 * those types) and History "created this as a copy of {ID}" / "made a copy:
 * {ID}" instead of two "relation added" entries. Subtasks get no relation.
 *
 * Copied: title (editable), notes, priority, tags (matched by name in the
 * target, others left out), dates, repeat (a new series), completion mode;
 * checklist (unchecked) and subtasks when their switches are on; assignees
 * only with the "Assignees" switch (a normal assignment: they are notified).
 * Not copied: comments, History, attachments, time spent, relations. The copy
 * starts in the first Not started status with the copier as creator.
 */
import { serverTimeOr, type ServerTimeMarker } from './contracts';
import { computeResponsibleIds, inheritedField } from './task';
import { mapTagsByName } from './move';
import { mapFieldsByName } from './fields';
import type {
  ChecklistItem,
  Column,
  FieldDef,
  CompletionMode,
  PersonId,
  ProjectId,
  Recurrence,
  Tag,
  Task,
  TaskId,
} from './types';
import { ContractError, LIMITS, sortColumns, validateTaskTitle, ensure } from './validation';

type CopyableTask<TS> = Pick<Task<TS>, 'title'> &
  Partial<
    Pick<
      Task<TS>,
      | 'kind'
      | 'description'
      | 'priority'
      | 'tagIds'
      | 'assigneeIds'
      | 'completion'
      | 'dueAt'
      | 'dueHasTime'
      | 'dueDate'
      | 'startAt'
      | 'startHasTime'
      | 'startDate'
      | 'checklist'
      | 'recurrence'
      | 'parentId'
      | 'order'
      | 'fields'
      | 'needsPhoto'
    >
  >;

type CopiedParent = {
  id: TaskId;
  ancestorIds: TaskId[];
  assigneeIds: PersonId[];
  inheritedIds: PersonId[];
};

export interface CopyTaskInput<TS> {
  original: {
    projectId: ProjectId;
    taskId: TaskId;
    task: CopyableTask<TS>;
    /** The original project's tags (to match names in the target). */
    tags: Record<string, Tag>;
    /** M4: the original project's field definitions (values map by name and type, E68). */
    fieldDefs?: Record<string, FieldDef<unknown>> | null;
  };
  target: {
    projectId: ProjectId;
    columns: readonly Column[];
    tags: Record<string, Tag>;
    defaultCompletionMode?: CompletionMode;
    fieldDefs?: Record<string, FieldDef<unknown>> | null;
  };
  title: string;
  includeSubtasks: boolean;
  includeChecklist: boolean;
  includeAssignees: boolean;
  /** Live descendants of the original (any depth), each with its parentId. */
  subtasks?: readonly { id: TaskId; task: CopyableTask<TS> }[];
  /** New client ids (Firestore `doc(collection(...)).id`), or the server's own for each original. */
  newId: (originalId: TaskId) => TaskId;
  actorId: PersonId;
  /** Order key of the copy in the target's first Not started status. */
  order: string;
}

export interface CopyResult<TS> {
  root: { id: TaskId; task: Task<TS> };
  subtasks: { id: TaskId; task: Task<TS> }[];
  droppedTagNames: string[];
  /** M4: fields the target doesn't have (T16 footnote "Fields {project} doesn't have are left out"). */
  droppedFieldNames: string[];
}

function uncheck(list: readonly ChecklistItem[] | undefined): ChecklistItem[] {
  return (list ?? []).slice(0, LIMITS.maxChecklistItems).map((c) => ({ ...c, done: false }));
}

function copyRecurrence(r: Recurrence | null | undefined, newId: TaskId): Recurrence | null {
  if (!r) return null;
  return {
    ...r,
    ends: { ...r.ends },
    anchor: { ...r.anchor },
    byWeekday: [...r.byWeekday],
    seriesId: newId,
    index: 0,
    nextTaskId: null,
    lastOne: false,
    previousTaskId: null,
    previousShortId: null,
  };
}

/** The copy and its subtasks, ready to write in one batch. */
export function buildTaskCopy<TS = ServerTimeMarker>(
  input: CopyTaskInput<TS>,
  now?: TS,
): CopyResult<TS> {
  const t = serverTimeOr(now);
  ensure(validateTaskTitle(input.title), 'title');
  if (!input.actorId) throw new ContractError('required', 'creatorId');
  if (input.original.task.kind === 'mirror') throw new ContractError('not_allowed', 'original');
  const open = sortColumns(input.target.columns).find((c) => c.category === 'open');
  if (!open) throw new ContractError('no_open_status', 'columns');
  const dropped = new Set<string>();
  const droppedFields = new Set<string>();

  const make = (
    src: CopyableTask<TS>,
    id: TaskId,
    title: string,
    parent: CopiedParent | null,
    order: string,
  ): Task<TS> => {
    const tags = mapTagsByName(src.tagIds ?? [], input.original.tags, input.target.tags);
    for (const n of tags.droppedTagNames) dropped.add(n);
    const mapped = mapFieldsByName(
      src.fields ?? null,
      input.original.fieldDefs,
      input.target.fieldDefs,
    );
    for (const n of mapped.droppedFieldNames) droppedFields.add(n);
    const assigneeIds = input.includeAssignees ? [...new Set(src.assigneeIds ?? [])] : [];
    const dueAt = src.dueAt ?? null;
    const startAt = src.startAt ?? null;
    return {
      kind: 'task',
      title: title.trim(),
      description: src.description ?? '',
      columnId: open.id,
      statusCategory: 'open',
      order,
      priority: src.priority ?? null,
      tagIds: tags.tagIds,
      assigneeIds,
      responsibleIds: computeResponsibleIds(assigneeIds, input.actorId),
      completion: {
        mode: src.completion?.mode ?? input.target.defaultCompletionMode ?? 'any',
        doneBy: {},
      },
      creatorId: input.actorId,
      startAt,
      startHasTime: startAt !== null && src.startHasTime === true,
      startDate: startAt !== null && src.startHasTime !== true ? (src.startDate ?? null) : null,
      dueAt,
      dueHasTime: dueAt !== null && src.dueHasTime === true,
      dueDate: dueAt !== null && src.dueHasTime !== true ? (src.dueDate ?? null) : null,
      parentId: parent ? parent.id : null,
      ancestorIds: parent ? [...parent.ancestorIds, parent.id] : [],
      ...inheritedField(parent),
      ...(src.needsPhoto ? { needsPhoto: true } : {}),
      checklist: input.includeChecklist ? uncheck(src.checklist) : [],
      ...(Object.keys(mapped.fields).length ? { fields: mapped.fields } : {}),
      recurrence: parent ? null : copyRecurrence(src.recurrence, id),
      archived: false,
      deletedAt: null,
      createdAt: t,
      updatedAt: t,
      lastModifiedBy: input.actorId,
    };
  };

  const rootId = input.newId(input.original.taskId);
  const root = make(input.original.task, rootId, input.title, null, input.order);
  root.copyOf = { projectId: input.original.projectId, taskId: input.original.taskId };

  const subtasks: { id: TaskId; task: Task<TS> }[] = [];
  if (input.includeSubtasks && input.subtasks?.length) {
    const idMap = new Map<TaskId, CopiedParent>([
      [
        input.original.taskId,
        { id: rootId, ancestorIds: [], assigneeIds: root.assigneeIds, inheritedIds: [] },
      ],
    ]);
    // Parents before children: repeat passes until every reachable subtask is placed.
    let pending = [...input.subtasks];
    for (let pass = 0; pass < 10 && pending.length; pass++) {
      const next: typeof pending = [];
      for (const s of pending) {
        if (s.task.kind === 'mirror') continue;
        const parent = s.task.parentId ? idMap.get(s.task.parentId) : undefined;
        if (!parent) {
          next.push(s);
          continue;
        }
        const id = input.newId(s.id);
        const task = make(s.task, id, s.task.title, parent, s.task.order ?? 'a0');
        subtasks.push({ id, task });
        idMap.set(s.id, {
          id,
          ancestorIds: task.ancestorIds ?? [],
          assigneeIds: task.assigneeIds,
          inheritedIds: task.inheritedIds ?? [],
        });
      }
      pending = next;
    }
  }
  return {
    root: { id: rootId, task: root },
    subtasks,
    droppedTagNames: [...dropped],
    droppedFieldNames: [...droppedFields],
  };
}
