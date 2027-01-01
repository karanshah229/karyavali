/**
 * Pure M2a decisions for the triggers (no Firebase imports, unit-tested).
 */
import {
  approverOf,
  completionResolution,
  liveFieldDefMap,
  mayFinish,
  type Column,
  type Completion,
  type FieldDef,
  type ProjectForApprover,
  type StatusCategory,
} from '@karyavali/shared';
import { completionOf, taskForApprover } from '../approval/plan';
import { valuesEqual } from '../lib/equality';
import type { DocData } from '../audit/diff';

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}
const isSet = (v: unknown): boolean => v !== undefined && v !== null;

/** The projectCards/{id} fields for a project (ux-spec E13). */
export function cardFields(
  project: DocData,
  taskAccessIds: readonly string[],
  /** KD-103: people with own tasks only, from `taskPeople`. */
  taskPeople: readonly string[],
): DocData {
  const memberIds = strings(project.memberIds);
  const access = strings(taskAccessIds).filter((id) => !memberIds.includes(id));
  const taskPeopleIds = taskPeople.filter((id) => !memberIds.includes(id)).sort();
  return {
    name: typeof project.name === 'string' ? project.name : '',
    key: typeof project.key === 'string' ? project.key : '',
    color: project.color ?? null,
    avatar: project.avatar ?? null,
    columns: Array.isArray(project.columns) ? project.columns : [],
    tags: project.tags && typeof project.tags === 'object' ? project.tags : {},
    deletedColumns:
      project.deletedColumns && typeof project.deletedColumns === 'object'
        ? project.deletedColumns
        : {},
    // M4 (E65): live field definitions, so task-only people can show field rows.
    fieldDefs: liveFieldDefMap(
      project.fieldDefs && typeof project.fieldDefs === 'object'
        ? (project.fieldDefs as Record<string, FieldDef<unknown>>)
        : {},
    ),
    archived: project.archived === true,
    personal: project.personal === true,
    ownerId: typeof project.ownerId === 'string' ? project.ownerId : null,
    memberIds,
    // KD-94: people who see only a task see who approves it.
    approver: project.approver ?? null,
    ownerApprover: project.ownerApprover ?? null,
    cannotApprove: strings(project.cannotApprove),
    taskAccessIds: [...access].sort(),
    taskPeopleIds,
    accessIds: [...new Set([...memberIds, ...access, ...taskPeopleIds])].sort(),
  };
}

/** Equal apart from updatedAt. */
export function sameCard(current: DocData, next: DocData): boolean {
  return Object.keys(next).every((k) => valuesEqual(current[k], next[k]));
}

/** Project fields shown on the card: a change refreshes it. */
export const CARD_SOURCE_FIELDS = [
  'name',
  'key',
  'color',
  'avatar',
  'columns',
  'tags',
  'deletedColumns',
  'fieldDefs',
  'archived',
  'personal',
  'ownerId',
  'memberIds',
  'approver',
  'ownerApprover',
  'cannotApprove',
] as const;

export function cardSourceChanged(before: DocData | null, after: DocData | null): boolean {
  if (!before || !after) return true;
  return CARD_SOURCE_FIELDS.some((f) => !valuesEqual(before[f], after[f]));
}

const doneOf = (d: DocData | null): boolean => !!d && d.statusCategory === 'done';
const liveOf = (d: DocData | null): boolean => !!d && !isSet(d.deletedAt);

/**
 * The task's completion became complete in this write but it is not in a
 * Done status: move it to the first Done status (ux-spec E22). Only when this
 * write changed the completion, the assignees or the mode and did NOT move the
 * status (a status move is explicit, e.g. a task-only person reopening).
 *
 * KD-94: a task with an approver waits for them instead, unless the part that completed it is the
 * approver's own. Taking the approver off a waiting task completes it.
 */
export function planCompletionResolution(
  before: DocData | null,
  after: DocData,
  columns: readonly Column[],
  project: ProjectForApprover = {},
): { columnId: string; statusCategory: StatusCategory } | null {
  if (after.kind === 'mirror' || isSet(after.deletedAt) || after.archived === true) return null;
  if (before && !valuesEqual(before.columnId, after.columnId)) return null;
  const changed =
    !before ||
    !valuesEqual(before.completion, after.completion) ||
    !valuesEqual(before.assigneeIds, after.assigneeIds) ||
    !valuesEqual(before.approver ?? null, after.approver ?? null) ||
    // KD-91: the photo arrived while it was archived or deleted.
    (after.needsPhoto === true && (before.archived === true || isSet(before.deletedAt)));
  if (!changed) return null;
  if (approverOf(taskForApprover(after), project) && !finishedByApprover(before, after, project))
    return null;
  const completion = after.completion as Partial<Completion<unknown>> | undefined;
  const target = completionResolution(
    {
      statusCategory: (after.statusCategory as StatusCategory) ?? 'open',
      assigneeIds: strings(after.assigneeIds),
      completion: {
        mode: completion?.mode === 'all' ? 'all' : 'any',
        doneBy: completion?.doneBy ?? {},
      },
    },
    columns,
  );
  return target ? { columnId: target.columnId, statusCategory: 'done' } : null;
}

/** The approver marked their own part done in this write: nobody is left to ask. */
function finishedByApprover(
  before: DocData | null,
  after: DocData,
  project: ProjectForApprover,
): boolean {
  const by = after.lastModifiedBy;
  const parts = (d: DocData | null) => Object.keys(d ? completionOf(d).doneBy : {});
  return (
    typeof by === 'string' &&
    parts(after).includes(by) &&
    !parts(before).includes(by) &&
    mayFinish(taskForApprover(after), project, by)
  );
}

/** Blocked tasks must be recomputed: done-ness or liveness of this task changed. */
export function blockerStateChanged(before: DocData | null, after: DocData | null): boolean {
  if (!before || !after) return false;
  return doneOf(before) !== doneOf(after) || liveOf(before) !== liveOf(after);
}

/** Parents whose subtaskCount / subtaskDoneCount may have changed. */
export function parentsToRecount(before: DocData | null, after: DocData | null): string[] {
  const parentOf = (d: DocData | null) =>
    d && typeof d.parentId === 'string' && d.parentId ? d.parentId : null;
  const b = parentOf(before);
  const a = parentOf(after);
  const out = new Set<string>();
  if (b !== a) {
    if (b) out.add(b);
    if (a) out.add(a);
  } else if (a) {
    if (!before || !after || doneOf(before) !== doneOf(after) || liveOf(before) !== liveOf(after))
      out.add(a);
  }
  return [...out];
}

/**
 * KD-103: people this write assigns, who were not assigned before it. Not a restore, which assigns
 * nobody again, and not the people of a Linked task or of one that moved away.
 */
export function newlyAssigned(before: DocData | null, after: DocData | null): string[] {
  if (!after || !liveOf(after) || after.kind === 'mirror' || isSet(after.movedTo)) return [];
  const had = strings(before?.assigneeIds);
  return [...new Set(strings(after.assigneeIds))].filter((id) => id && !had.includes(id));
}

/** People whose task-only access may have changed with this task write. */
export function taskAccessPeople(before: DocData | null, after: DocData | null): string[] {
  const people = (d: DocData | null) => [...strings(d?.responsibleIds), ...strings(d?.assigneeIds)];
  const b = people(before);
  const a = people(after);
  if (liveOf(before) !== liveOf(after)) return [...new Set([...b, ...a])];
  const out = new Set<string>();
  for (const id of a) if (!b.includes(id)) out.add(id);
  for (const id of b) if (!a.includes(id)) out.add(id);
  return [...out];
}

/**
 * Notification hook (M2b): who would be told about a new comment, per
 * decision #7 (assignees, creator, @mentioned, previous commenters; never the
 * author). M2a writes no Inbox items and sends no pushes (ux-spec E39); the
 * M2b fan-out takes this plan, drops people who cannot see the task, and
 * picks the strongest reason per person (mention > reply > comment).
 */
export interface CommentNotificationPlan {
  mentioned: string[];
  repliedTo: string | null;
  others: string[];
}

export function planCommentNotifications(input: {
  authorId: string;
  assigneeIds: readonly string[];
  creatorId: string | null;
  mentionIds: readonly string[];
  parentAuthorId: string | null;
  previousCommenterIds: readonly string[];
}): CommentNotificationPlan {
  const author = input.authorId;
  const mentioned = [...new Set(input.mentionIds)].filter((id) => id !== author);
  const repliedTo =
    input.parentAuthorId &&
    input.parentAuthorId !== author &&
    !mentioned.includes(input.parentAuthorId)
      ? input.parentAuthorId
      : null;
  const taken = new Set([author, ...mentioned, ...(repliedTo ? [repliedTo] : [])]);
  const others: string[] = [];
  for (const id of [
    ...input.assigneeIds,
    ...(input.creatorId ? [input.creatorId] : []),
    ...input.previousCommenterIds,
  ])
    if (!taken.has(id)) {
      taken.add(id);
      others.push(id);
    }
  return { mentioned, repliedTo, others };
}
