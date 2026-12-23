import {
  sortColumns,
  type AuditEvent,
  type Project,
  type Task,
  type TimestampLike,
} from '@karyavali/shared';

import type { HistoryEvent, Pin, ProjectDoc, SyncMeta, TaskDoc } from './types';

/** Millis of a Firestore timestamp, or null (missing, or a pending serverTimestamp). */
export function millis(ts: TimestampLike | null | undefined): number | null {
  try {
    return ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null;
  } catch {
    return null;
  }
}

const NO_META: SyncMeta = { pending: false, fromCache: false };

export function toProjectDoc(
  id: string,
  data: Partial<Project<TimestampLike>>,
  meta: SyncMeta = NO_META,
): ProjectDoc {
  return {
    ...(data as Project<TimestampLike>),
    id,
    name: data.name ?? '',
    key: data.key ?? '',
    nextNumber: data.nextNumber ?? 1,
    ownerId: data.ownerId ?? '',
    memberIds: data.memberIds ?? [],
    columns: sortColumns(data.columns ?? []),
    tags: data.tags ?? {},
    defaultCompletionMode: data.defaultCompletionMode === 'all' ? 'all' : 'any',
    defaultAssignee:
      typeof data.defaultAssignee === 'string' && data.defaultAssignee
        ? data.defaultAssignee
        : null,
    archived: data.archived === true,
    personal: data.personal === true || id.startsWith('personal_'),
    color: data.color ?? null,
    avatar: data.avatar ?? null,
    description: data.description ?? null,
    pending: meta.pending,
    fromCache: meta.fromCache,
  };
}

export function toTaskDoc(
  projectId: string,
  id: string,
  data: Partial<Task<TimestampLike>>,
  meta: SyncMeta = NO_META,
): TaskDoc {
  return {
    ...(data as Task<TimestampLike>),
    id,
    projectId,
    kind: data.kind ?? 'task',
    title: data.title ?? '',
    columnId: data.columnId ?? '',
    statusCategory: data.statusCategory ?? 'open',
    order: data.order ?? 'a0',
    priority: data.priority ?? null,
    tagIds: data.tagIds ?? [],
    assigneeIds: data.assigneeIds ?? [],
    completion: data.completion ?? { mode: 'any', doneBy: {} },
    creatorId: data.creatorId ?? '',
    parentId: data.parentId ?? null,
    checklist: data.checklist ?? [],
    archived: data.archived === true,
    deletedAt: data.deletedAt ?? null,
    pending: meta.pending,
    fromCache: meta.fromCache,
  };
}

/** Project id of a task document path `projects/{projectId}/tasks/{taskId}`. */
export function projectIdFromTaskPath(path: string): string {
  const parts = path.split('/');
  const i = parts.indexOf('projects');
  return i >= 0 ? (parts[i + 1] ?? '') : '';
}

export function toHistoryEvent(id: string, data: Partial<AuditEvent<TimestampLike>>): HistoryEvent {
  return {
    id,
    at: data.at as TimestampLike,
    actorId: data.actorId ?? null,
    actorKind: data.actorKind ?? 'user',
    type: data.type ?? 'field_changed',
    field: data.field ?? null,
    old: data.old ?? null,
    new: data.new ?? null,
    meta: data.meta ?? null,
  };
}

export function toPin(id: string, data: Partial<Omit<Pin, 'id'>>): Pin | null {
  if ((data.kind !== 'project' && data.kind !== 'task') || !data.projectId) return null;
  return {
    id,
    kind: data.kind,
    projectId: data.projectId,
    taskId: data.taskId ?? null,
    order: data.order ?? 'a0',
  };
}
