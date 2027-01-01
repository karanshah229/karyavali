/**
 * M3 flows around one task (ux-spec 12A.3 T15, 12A.7 T19, 12A.8 T16): picker row states, the T19
 * body lines and the T16 defaults. Pure, unit-tested (m3-flows.test.ts).
 */
import {
  droppedFieldNames,
  linkedTaskBlocker,
  mapTagsByName,
  moveConfirmation,
  type Role,
  type Tag,
} from '@karyavali/shared';

import type { ProjectDoc, TaskDoc } from '@/data/types';
import { fmt, plural } from '@/i18n';

import { LS } from '../m3-strings';

// ---------- T15 project picker ----------

export type PickerMode = 'add' | 'move';

export type PickerRowState =
  | { kind: 'eligible' }
  | { kind: 'added' }
  | { kind: 'already' }
  | { kind: 'view_only' }
  | { kind: 'hidden' };

/** Row state of one project in T15 (the task's own project is not listed). */
export function pickerRowState(input: {
  mode: PickerMode;
  project: Pick<ProjectDoc, 'id' | 'archived'>;
  taskProjectId: string;
  role: Role | null;
  /** Add mode: a live Linked task of this task is in that project. */
  linkedThere: boolean;
  /** Add mode: it was added during this visit of the sheet. */
  addedHere: boolean;
}): PickerRowState {
  if (input.project.id === input.taskProjectId || input.project.archived) return { kind: 'hidden' };
  if (input.mode === 'move') {
    return input.role === 'owner' || input.role === 'member'
      ? { kind: 'eligible' }
      : { kind: 'view_only' };
  }
  const blocker = linkedTaskBlocker({
    sourceProjectId: input.taskProjectId,
    holderProjectId: input.project.id,
    holderRole: input.role,
    holderArchived: input.project.archived,
    alreadyThere: input.linkedThere,
  });
  if (blocker === 'own_project' || blocker === 'archived') return { kind: 'hidden' };
  if (blocker === 'not_editor') return { kind: 'view_only' };
  if (blocker === 'already_here') return input.addedHere ? { kind: 'added' } : { kind: 'already' };
  return { kind: 'eligible' };
}

/** "Only you" / "1 person" / "{n} people". */
export function peopleSubtitle(project: Pick<ProjectDoc, 'memberIds' | 'personal'>): string {
  const n = project.memberIds.length;
  if (project.personal || n <= 1) return LS.picker.onlyYou;
  return plural(n, { one: LS.picker.onePerson, other: LS.picker.people });
}

/** T15 candidates in J1 order (pinned first, then recent activity), not the task's own project. */
export function pickerProjects(
  projects: readonly ProjectDoc[],
  taskProjectId: string,
  pinned: ReadonlySet<string>,
  search: string,
): ProjectDoc[] {
  const q = search.trim().toLowerCase();
  const list = projects.filter(
    (p) => !p.archived && p.id !== taskProjectId && (!q || p.name.toLowerCase().includes(q)),
  );
  return [...list.filter((p) => pinned.has(p.id)), ...list.filter((p) => !pinned.has(p.id))];
}

// ---------- T19 move confirmation ----------

export function moveLines(input: {
  task: Pick<TaskDoc, 'tagIds' | 'assigneeIds' | 'statusCategory' | 'parentId' | 'mirrorCount'> & {
    fields?: TaskDoc['fields'];
  };
  sourceTags: Record<string, Tag>;
  target: Pick<ProjectDoc, 'name' | 'columns' | 'tags' | 'memberIds'> & {
    fieldDefs?: ProjectDoc['fieldDefs'];
  };
  subtaskCount: number;
  parentShortId: string | null;
  nameOf(id: string): string;
  /** M4: the source project's fields (T19 "Fields … are removed"). */
  sourceFieldDefs?: ProjectDoc['fieldDefs'];
}): { title: string; lines: string[] } {
  const c = moveConfirmation({
    task: input.task,
    sourceTags: input.sourceTags,
    target: input.target,
    subtaskCount: input.subtaskCount,
  });
  const project = input.target.name;
  const lines = [fmt(LS.move.goesTo, { status: c.statusName ?? LS.move.aStatus })];
  if (c.subtaskCount > 0)
    lines.push(plural(c.subtaskCount, { one: LS.move.subtasksOne, other: LS.move.subtasks }));
  if (c.becomesTopLevel && input.parentShortId)
    lines.push(fmt(LS.move.topLevel, { id: input.parentShortId }));
  if (c.droppedTagNames.length)
    lines.push(fmt(LS.move.tags, { project, tags: c.droppedTagNames.join(', ') }));
  const droppedFields = droppedFieldNames(
    input.task.fields,
    input.sourceFieldDefs,
    input.target.fieldDefs,
  );
  if (droppedFields.length)
    lines.push(fmt(LS.move.fields, { project, fields: droppedFields.join(', ') }));
  if (c.assigneesNotInTarget.length === 1)
    lines.push(
      fmt(LS.move.assigneeOne, {
        name: input.nameOf(c.assigneesNotInTarget[0] as string),
        project,
      }),
    );
  else if (c.assigneesNotInTarget.length > 1)
    lines.push(fmt(LS.move.assignees, { n: c.assigneesNotInTarget.length, project }));
  if (c.keepsLinkedTasks) lines.push(LS.move.linked);
  return { title: fmt(LS.move.title, { project }), lines };
}

// ---------- T16 make a copy ----------

/**
 * Default target: the task's project when you can add tasks there, else your Default project
 * (`defaultId`, KD-101; null: Personal).
 */
export function defaultCopyTarget(
  taskProjectId: string,
  editable: readonly Pick<ProjectDoc, 'id' | 'personal'>[],
  defaultId: string | null = null,
): string | null {
  if (editable.some((p) => p.id === taskProjectId)) return taskProjectId;
  if (defaultId && editable.some((p) => p.id === defaultId)) return defaultId;
  return editable.find((p) => p.personal)?.id ?? editable[0]?.id ?? null;
}

/** M4: "Fields {project} doesn't have are left out: {fields}." or null (T16), for all tasks copied. */
export function copyFieldsNote(
  tasks: readonly Pick<TaskDoc, 'fields'>[],
  sourceDefs: ProjectDoc['fieldDefs'],
  target: Pick<ProjectDoc, 'name' | 'fieldDefs'> | null,
): string | null {
  if (!target) return null;
  const names = [
    ...new Set(tasks.flatMap((t) => droppedFieldNames(t.fields, sourceDefs, target.fieldDefs))),
  ];
  return names.length
    ? fmt(LS.copy.fieldsNote, { project: target.name, fields: names.join(', ') })
    : null;
}

/** "Tags not in {project} are left out: {tags}." or null, for all tasks copied. */
export function copyTagsNote(
  tasks: readonly Pick<TaskDoc, 'tagIds'>[],
  sourceTags: Record<string, Tag>,
  target: Pick<ProjectDoc, 'name' | 'tags'> | null,
): string | null {
  if (!target) return null;
  const tagIds = [...new Set(tasks.flatMap((t) => t.tagIds ?? []))];
  const { droppedTagNames } = mapTagsByName(tagIds, sourceTags, target.tags);
  return droppedTagNames.length
    ? fmt(LS.copy.tagsNote, { project: target.name, tags: droppedTagNames.join(', ') })
    : null;
}

/**
 * Subtasks of these tasks are missing here: fewer than the server counted (`subtaskCount`: direct
 * ones, archived included).
 */
export function lacksSubtasks(
  tasks: readonly Pick<TaskDoc, 'id' | 'parentId' | 'subtaskCount'>[],
): boolean {
  const found = new Map<string, number>();
  for (const t of tasks) if (t.parentId) found.set(t.parentId, (found.get(t.parentId) ?? 0) + 1);
  return tasks.some((t) => (t.subtaskCount ?? 0) > (found.get(t.id) ?? 0));
}

/**
 * "People who aren't Members of {project} see only their own tasks there." when some assignees of the tasks copied
 * aren't members.
 */
export function copyAssigneesHint(
  tasks: readonly Pick<TaskDoc, 'assigneeIds'>[],
  target: Pick<ProjectDoc, 'name' | 'memberIds'> | null,
): string | null {
  if (!target) return null;
  return tasks.some((t) => t.assigneeIds.some((id) => !target.memberIds.includes(id)))
    ? fmt(LS.copy.assigneesHint, { project: target.name })
    : null;
}

// ---------- T17 task picker ----------

export type TaskPickerRow = {
  /** The row as found (may be a Linked task elsewhere). */
  task: TaskDoc;
  /** What gets added: the task itself, or a Linked task's original when visible. */
  original: TaskDoc | null;
  projectName: string;
  state: 'eligible' | 'already' | 'cant_see';
};

export type TaskPickerModel = {
  assigned: TaskPickerRow[];
  recent: TaskPickerRow[];
  results: TaskPickerRow[];
  searching: boolean;
};

const keyOf = (projectId: string, taskId: string) => `${projectId}/${taskId}`;

/**
 * T17 sections (12A.5): before typing "Assigned to you" (open, overdue and due first, then by
 * priority, max 20) and "Recent" (last 5 from other projects); after typing "Tasks" matching the
 * title or a current or old ID. Tasks in this project, archived, deleted and moved ones are left
 * out; "Already here" when this project has its Linked task; a Linked task whose original you
 * can't see is dimmed.
 */
export function taskPickerModel(input: {
  tasks: readonly TaskDoc[];
  projects: ReadonlyMap<string, Pick<ProjectDoc, 'name' | 'key'>>;
  holderProjectId: string;
  /** `${projectId}/${taskId}` of originals already shown in this project. */
  linkedHere: ReadonlySet<string>;
  me: string | null;
  recent: readonly { projectId: string; taskId: string }[];
  query: string;
  dueMs(task: TaskDoc): number | null;
  nowMs: number;
}): TaskPickerModel {
  const byKey = new Map<string, TaskDoc>();
  for (const t of input.tasks) byKey.set(keyOf(t.projectId, t.id), t);
  const usable = (t: TaskDoc) =>
    t.projectId !== input.holderProjectId && !t.archived && !t.deletedAt && !t.movedTo;

  const row = (t: TaskDoc): TaskPickerRow | null => {
    if (!usable(t)) return null;
    const original =
      t.kind === 'mirror' && t.source
        ? (byKey.get(keyOf(t.source.projectId, t.source.taskId)) ?? null)
        : t;
    if (original && original.projectId === input.holderProjectId) return null;
    const projectName = input.projects.get(t.projectId)?.name ?? '';
    if (!original || original.deletedAt)
      return { task: t, original: null, projectName, state: 'cant_see' };
    const already = input.linkedHere.has(keyOf(original.projectId, original.id));
    return { task: t, original, projectName, state: already ? 'already' : 'eligible' };
  };

  const q = input.query.trim().toLowerCase();
  if (q) {
    const words = q.split(/\s+/);
    const results: TaskPickerRow[] = [];
    for (const t of input.tasks) {
      const key = input.projects.get(t.projectId)?.key ?? '';
      const id = t.number ? `${key}-${t.number}` : null;
      const hay = t.title.toLowerCase();
      const hit =
        words.every((w) => hay.includes(w)) ||
        (!!id && id.toLowerCase() === q) ||
        (t.previousShortIds ?? []).some((old) => old.toLowerCase() === q);
      if (!hit) continue;
      const r = row(t);
      if (r) results.push(r);
    }
    return { assigned: [], recent: [], results: results.slice(0, 50), searching: true };
  }

  const mine = input.tasks
    .filter(
      (t) =>
        !!input.me &&
        t.kind !== 'mirror' &&
        t.statusCategory !== 'done' &&
        (t.assigneeIds ?? []).includes(input.me),
    )
    .sort((a, b) => {
      const da = input.dueMs(a);
      const db = input.dueMs(b);
      if ((da == null) !== (db == null)) return da == null ? 1 : -1;
      if (da != null && db != null && da !== db) return da - db;
      return PRIORITY_RANK_OF(b) - PRIORITY_RANK_OF(a);
    });
  const assigned = mine
    .map(row)
    .filter((r): r is TaskPickerRow => !!r)
    .slice(0, 20);
  const recent = input.recent
    .map((e) => byKey.get(keyOf(e.projectId, e.taskId)))
    .filter((t): t is TaskDoc => !!t)
    .map(row)
    .filter((r): r is TaskPickerRow => !!r)
    .slice(0, 5);
  return { assigned, recent, results: [], searching: false };
}

const RANK: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1 };
const PRIORITY_RANK_OF = (t: TaskDoc) => RANK[t.priority ?? ''] ?? 0;
