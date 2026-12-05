/**
 * Comments (M2: F1–F5): write contracts, @mentions, one-level threads and
 * reactions for projects/{p}/tasks/{t}/comments/{commentId}.
 *
 * Who may write (enforced by firestore.rules):
 * - create: owners and members, and the task's assignees / responsible people
 *   (task-only access). Viewers do not comment (A11).
 * - edit / delete: the author only, while the comment is not deleted.
 * - reactions: anyone who may comment, their own entry only.
 *
 * Mentions are stored in the body as `@{personId}` tokens so each viewer sees
 * their own name for that person (L2). Use `mentionToken(pid)` when the user
 * picks someone in the @ list, and `commentSegments(body)` to render.
 * onCommentWrite writes History and (M2b) notifies the recipients.
 */
import { stampPatch, serverTimeOr, type Patch, type ServerTimeMarker } from './contracts';
import type { Comment, PersonId, ReactionKey } from './types';
import { REACTION_EMOJI, REACTION_KEYS } from './types';
import { ContractError, ensure, LIMITS, validateCommentBody } from './validation';
import { MAX_COMMENT_ATTACHMENTS } from './attachments';

// ---------------------------------------------------------------- mentions

const PERSON_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MENTION = /@\{([A-Za-z0-9_-]{1,128})\}/g;

/** The token to insert for a mention of `personId`. */
export function mentionToken(personId: PersonId): string {
  if (!PERSON_ID.test(personId)) throw new ContractError('invalid', 'personId');
  return `@{${personId}}`;
}

/** Unique person ids mentioned in a body, in order of first appearance. */
export function parseMentions(body: string): PersonId[] {
  const out: PersonId[] = [];
  for (const m of body.matchAll(MENTION)) {
    const id = m[1] as string;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export type CommentSegment =
  { kind: 'text'; text: string } | { kind: 'mention'; personId: PersonId };

/** Split a body into text and mention segments for rendering. */
export function commentSegments(body: string): CommentSegment[] {
  const out: CommentSegment[] = [];
  let last = 0;
  for (const m of body.matchAll(MENTION)) {
    const at = m.index;
    if (at > last) out.push({ kind: 'text', text: body.slice(last, at) });
    out.push({ kind: 'mention', personId: m[1] as string });
    last = at + m[0].length;
  }
  if (last < body.length) out.push({ kind: 'text', text: body.slice(last) });
  return out;
}

/** Plain text of a body with mentions as "@Name" (previews, notifications, screen readers). */
export function commentPlainText(
  body: string,
  nameOf: (personId: PersonId) => string | null | undefined,
): string {
  return commentSegments(body)
    .map((s) => (s.kind === 'text' ? s.text : `@${nameOf(s.personId) ?? '…'}`))
    .join('');
}

/**
 * Trimmed body and its mentions. `allowEmpty`: the comment has attachments,
 * so a comment with only files and no text is fine (12.4.7 "Send enabled when
 * text is not empty or an attachment is added").
 */
function checkedBody(body: string, allowEmpty = false): { body: string; mentionIds: PersonId[] } {
  if (!(allowEmpty && typeof body === 'string' && body.trim() === ''))
    ensure(validateCommentBody(body), 'body');
  const trimmed = body.trim();
  const mentionIds = parseMentions(trimmed);
  if (mentionIds.length > LIMITS.maxMentions) throw new ContractError('too_many', 'mentionIds');
  return { body: trimmed, mentionIds };
}

// ---------------------------------------------------------------- writes

export interface NewCommentInput {
  authorId: PersonId;
  body: string;
  /**
   * Reply target. Pass the comment being replied to: replying to a reply
   * attaches to its top-level comment (threads are one level).
   */
  replyTo?: { id: string; parentCommentId?: string | null } | null;
  /**
   * M2b: ids of attachment docs created for this comment (`buildAttachment`
   * with `commentId`), max MAX_COMMENT_ATTACHMENTS, set only at creation.
   * With at least one, `body` may be empty (a comment with only files).
   */
  attachmentIds?: string[];
}

/** Thread id a reply to `comment` should use (its top-level comment). */
export function replyTargetId(comment: { id: string; parentCommentId?: string | null }): string {
  return comment.parentCommentId ?? comment.id;
}

/**
 * A new comment doc (create with `setDoc` on a client-generated id, so it
 * shows at once offline with a "Sending" clock until synced).
 */
export function buildNewComment<TS = ServerTimeMarker>(
  input: NewCommentInput,
  now?: TS,
): Comment<TS> {
  const t = serverTimeOr(now);
  if (!input.authorId) throw new ContractError('required', 'authorId');
  const attachmentIds = [...new Set(input.attachmentIds ?? [])];
  if (attachmentIds.length > MAX_COMMENT_ATTACHMENTS)
    throw new ContractError('too_many', 'attachmentIds');
  if (attachmentIds.some((id) => !id || id.includes('/')))
    throw new ContractError('invalid', 'attachmentIds');
  const { body, mentionIds } = checkedBody(input.body, attachmentIds.length > 0);
  return {
    authorId: input.authorId,
    body,
    parentCommentId: input.replyTo ? replyTargetId(input.replyTo) : null,
    mentionIds,
    reactions: {},
    ...(attachmentIds.length ? { attachmentIds } : {}),
    createdAt: t,
    editedAt: null,
    deletedAt: null,
    updatedAt: t,
    lastModifiedBy: input.authorId,
  };
}

type ExistingComment = Pick<Comment<unknown>, 'authorId' | 'deletedAt'> &
  Partial<Pick<Comment<unknown>, 'attachmentIds'>>;

function ownLiveComment(comment: ExistingComment, actorId: PersonId): void {
  if (comment.authorId !== actorId) throw new ContractError('not_allowed', 'authorId');
  if (comment.deletedAt != null) throw new ContractError('deleted', 'deletedAt');
}

/**
 * Author edits their comment (shows "Edited"). The text may be emptied only
 * when the comment has attachments (pass `attachmentIds`).
 */
export function editComment<TS = ServerTimeMarker>(
  comment: ExistingComment,
  body: string,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  ownLiveComment(comment, actorId);
  const t = serverTimeOr(now);
  const checked = checkedBody(body, (comment.attachmentIds?.length ?? 0) > 0);
  return stampPatch(actorId, t, { ...checked, editedAt: t });
}

/**
 * Author deletes their comment: soft delete, and the body and mentions are
 * cleared on the comment. History shows everyone "deleted a comment"; the old
 * text is kept server-side and readable only by its author at
 * people/{authorId}/deletedComments/{deletedCommentDocId(...)} (A27 revised).
 * Replies stay.
 */
export function deleteComment<TS = ServerTimeMarker>(
  comment: ExistingComment,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  ownLiveComment(comment, actorId);
  const t = serverTimeOr(now);
  return stampPatch(actorId, t, { deletedAt: t, body: '', mentionIds: [] });
}

/** Doc id of a deleted comment's saved text under people/{authorId}/deletedComments. */
export function deletedCommentDocId(projectId: string, taskId: string, commentId: string): string {
  return `${projectId}__${taskId}__${commentId}`;
}

/** people/{authorId}/deletedComments/{id}: server-written, author-only. */
export interface DeletedCommentText<TS> {
  projectId: string;
  taskId: string;
  commentId: string;
  body: string;
  deletedAt: TS;
}

/**
 * First group of the @ list for a task-only person (ux-spec E37), who can
 * read only the task: its assignees, its creator and the comment authors,
 * without me, in that order. Members use the project members instead. Who is
 * actually notified is decided by the Function.
 */
export function mentionCandidates(
  task: { assigneeIds: readonly PersonId[]; creatorId: PersonId },
  commentAuthorIds: readonly PersonId[],
  me: PersonId,
): PersonId[] {
  const out: PersonId[] = [];
  for (const id of [...task.assigneeIds, task.creatorId, ...commentAuthorIds])
    if (id && id !== me && !out.includes(id)) out.push(id);
  return out;
}

// ---------------------------------------------------------------- reactions

export function isReactionKey(v: unknown): v is ReactionKey {
  return (REACTION_KEYS as readonly unknown[]).includes(v);
}

/**
 * Add or remove my reaction `key` on a comment. Writes only my entry
 * (`reactions.<pid>`); not recorded in History.
 */
export function toggleReaction<TS = ServerTimeMarker>(
  comment: Pick<Comment<unknown>, 'reactions' | 'deletedAt'>,
  key: ReactionKey,
  actorId: PersonId,
  now?: TS,
): Patch<TS> {
  if (!isReactionKey(key)) throw new ContractError('invalid', 'reaction');
  if (comment.deletedAt != null) throw new ContractError('deleted', 'deletedAt');
  if (!PERSON_ID.test(actorId)) throw new ContractError('invalid', 'lastModifiedBy');
  const mine = (comment.reactions?.[actorId] ?? []).filter(isReactionKey);
  const next = mine.includes(key) ? mine.filter((k) => k !== key) : [...mine, key];
  const ordered = REACTION_KEYS.filter((k) => next.includes(k));
  return stampPatch(actorId, serverTimeOr(now), { [`reactions.${actorId}`]: ordered });
}

export interface ReactionCount {
  key: ReactionKey;
  emoji: string;
  count: number;
  personIds: PersonId[];
  mine: boolean;
}

/** Reaction chips under a comment, in the fixed order, only those with a count. */
export function reactionSummary(
  comment: Pick<Comment<unknown>, 'reactions'>,
  viewerId: PersonId | null,
): ReactionCount[] {
  const byKey = new Map<ReactionKey, PersonId[]>();
  for (const [personId, keys] of Object.entries(comment.reactions ?? {})) {
    for (const k of Array.isArray(keys) ? keys : []) {
      if (!isReactionKey(k)) continue;
      const list = byKey.get(k) ?? [];
      if (!list.includes(personId)) list.push(personId);
      byKey.set(k, list);
    }
  }
  return REACTION_KEYS.filter((k) => (byKey.get(k)?.length ?? 0) > 0).map((k) => {
    const personIds = byKey.get(k) as PersonId[];
    return {
      key: k,
      emoji: REACTION_EMOJI[k],
      count: personIds.length,
      personIds,
      mine: viewerId !== null && personIds.includes(viewerId),
    };
  });
}

// ---------------------------------------------------------------- threads

export interface CommentThread<C> {
  comment: C;
  replies: C[];
}

/**
 * Group comments (any order) into threads: top-level comments oldest first,
 * each with its replies oldest first. Replies whose parent is missing are
 * shown as top-level. A deleted top-level comment with no live replies is
 * dropped; with replies it stays as a "Comment deleted" placeholder.
 */
export function groupThreads<
  C extends {
    id: string;
    parentCommentId?: string | null;
    deletedAt?: unknown;
    createdAtMs: number | null;
  },
>(comments: readonly C[]): CommentThread<C>[] {
  const byTime = (a: C, b: C) =>
    (a.createdAtMs ?? Number.MAX_SAFE_INTEGER) - (b.createdAtMs ?? Number.MAX_SAFE_INTEGER);
  const ids = new Set(comments.map((c) => c.id));
  const tops = comments.filter((c) => !c.parentCommentId || !ids.has(c.parentCommentId));
  const out: CommentThread<C>[] = [];
  for (const top of [...tops].sort(byTime)) {
    const replies = comments
      .filter((c) => c.parentCommentId === top.id && c.deletedAt == null)
      .sort(byTime);
    if (top.deletedAt != null && replies.length === 0) continue;
    out.push({ comment: top, replies });
  }
  return out;
}
