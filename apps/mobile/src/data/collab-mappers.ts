import {
  sortColumns,
  type Comment,
  type ProjectCard,
  type Relation,
  type TimestampLike,
} from '@karyavali/shared';

import { millis } from './mappers';

import type { ProjectDoc, SyncMeta } from './types';

/**
 * View models for the M2 collaboration documents (comments, relations, project cards, public
 * profiles). Pure: unit-tested without Firestore.
 */

/** projects/{p}/tasks/{t}/comments/{id} as the UI uses it. */
export type CommentDoc = Comment<TimestampLike> &
  SyncMeta & {
    id: string;
    /** Server time in ms; null while the serverTimestamp is pending (just sent, or offline). */
    createdAtMs: number | null;
    edited: boolean;
    deleted: boolean;
  };

/** projects/{p}/tasks/{t}/links/{id} (Relations). */
export type RelationDoc = Relation<TimestampLike> & SyncMeta & { id: string };

export function toCommentDoc(
  id: string,
  data: Partial<Comment<TimestampLike>>,
  meta: SyncMeta,
): CommentDoc {
  return {
    ...(data as Comment<TimestampLike>),
    id,
    authorId: data.authorId ?? '',
    body: data.body ?? '',
    parentCommentId: data.parentCommentId ?? null,
    mentionIds: data.mentionIds ?? [],
    reactions: data.reactions ?? {},
    editedAt: data.editedAt ?? null,
    deletedAt: data.deletedAt ?? null,
    createdAtMs: millis(data.createdAt ?? null),
    edited: data.editedAt != null,
    deleted: data.deletedAt != null,
    pending: meta.pending,
    fromCache: meta.fromCache,
  };
}

export function toRelationDoc(
  id: string,
  data: Partial<Relation<TimestampLike>>,
  meta: SyncMeta,
): RelationDoc | null {
  if (!data.type || !data.otherProjectId || !data.otherTaskId) return null;
  return {
    ...(data as Relation<TimestampLike>),
    id,
    deletedAt: data.deletedAt ?? null,
    pending: meta.pending,
    fromCache: meta.fromCache,
  };
}

/**
 * A project card (projectCards/{id}, readable by task-only people) in the ProjectDoc shape, so
 * task screens can use either. Fields a card lacks get neutral defaults.
 */
export function projectCardAsProject(
  card: Omit<ProjectCard<TimestampLike>, never> & SyncMeta & { id: string },
): ProjectDoc {
  return {
    id: card.id,
    name: card.name ?? '',
    key: card.key ?? '',
    nextNumber: 0,
    ownerId: card.ownerId ?? '',
    // KD-94: who approves the task they see.
    approver: card.approver ?? null,
    ownerApprover: card.ownerApprover ?? null,
    cannotApprove: card.cannotApprove ?? [],
    memberIds: card.memberIds ?? [],
    columns: sortColumns(card.columns ?? []),
    tags: card.tags ?? {},
    deletedColumns: card.deletedColumns ?? {},
    // M4: live field definitions, so task-only people see field rows in T3 (E65).
    ...(card.fieldDefs ? { fieldDefs: card.fieldDefs } : {}),
    defaultCompletionMode: 'any',
    archived: card.archived === true,
    personal: card.personal === true || card.id.startsWith('personal_'),
    color: card.color ?? null,
    avatar: card.avatar ?? null,
    description: null,
    createdAt: card.updatedAt,
    updatedAt: card.updatedAt,
    lastModifiedBy: '',
    pending: card.pending,
    fromCache: card.fromCache,
  };
}
