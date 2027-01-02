import { Clock, File as FileIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import {
  commentPreviewText,
  commentSegments,
  maskMentions,
  isImageMime,
  reactionSummary,
  type ReactionCount,
} from '@karyavali/shared';

import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { CommentDoc } from '@/data/collab-mappers';
import { spokenTime, VS } from '@/features/voice';
import { fmt, plural, useTimeAgo } from '@/i18n';
import { cn } from '@/lib/utils';

import { useComposerDock, type ViewNode } from './composer-dock';
import { AS } from '../../attachment-strings';
import { CS } from '../../collab-strings';
import { playsInPlace } from '../../domain/voice-notes';
import { AttachmentThumb } from '../attachments/attachment-thumb';
import { useCommentAttachments, useTaskAttachments } from '../attachments/attachments-context';
import { VoiceNoteRow } from '../attachments/voice-note-row';
import { MarkdownView } from '../markdown-view';

import type { PeopleDirectory } from '../../hooks/use-people-directory';

/**
 * Body as the notes' markdown (KD-29): headings, lists, quotes, code, links, with mention tokens
 * (each viewer's name for the person) highlighted. Mentions are masked before the markdown is
 * parsed, so no markdown rule can change or split them.
 */
export function CommentBody({
  body,
  nameOf,
}: {
  body: string;
  nameOf: (personId: string) => string;
}) {
  const masked = React.useMemo(() => maskMentions(body), [body]);
  const mentions = React.useMemo(
    () => ({ personIds: masked.personIds, nameOf }),
    [masked.personIds, nameOf],
  );
  return <MarkdownView source={masked.text} size="comment" mentions={mentions} />;
}

/** Mentions show the person's name (never "You"). */
export function mentionName(directory: PeopleDirectory): (personId: string) => string {
  return (personId) => directory.person(personId).name;
}

/** Copied text ("Copy text"): the markdown as written, mentions as names with no "at" sign. */
export function spokenBody(body: string, nameOf: (personId: string) => string): string {
  return commentSegments(body)
    .map((s) => (s.kind === 'text' ? s.text : nameOf(s.personId)))
    .join('');
}

/** Screen-reader text (KD-29): markdown syntax stripped, mentions read as names, no "at" sign. */
export function spokenText(body: string, nameOf: (personId: string) => string): string {
  return commentPreviewText(body, nameOf, { at: false });
}

export function reactionChipLabel(r: ReactionCount): string {
  const name = CS.comments.reactionNames[r.key];
  const base = plural(
    r.count,
    { one: CS.comments.chipLabelOne, other: CS.comments.chipLabel },
    { name },
  );
  return r.mine ? `${base}, ${CS.comments.includingYou}` : base;
}

/** "Amit, 2 hours ago. Can you check the router? Edited. Reactions: thumbs up 2, including you. 1 reply." */
export function commentLabel(input: {
  name: string;
  time: string;
  text: string;
  edited: boolean;
  reactions: readonly ReactionCount[];
  replies: number;
}): string {
  const parts = [
    fmt(CS.comments.rowLabel, { name: input.name, time: input.time, text: input.text }),
  ];
  if (input.edited) parts.push(CS.comments.editedLabel);
  if (input.reactions.length)
    parts.push(
      fmt(CS.comments.reactionsLabel, {
        list: input.reactions
          .map(
            (r) =>
              `${fmt(CS.comments.reactionPart, { name: CS.comments.reactionNames[r.key].toLowerCase(), n: r.count })}${r.mine ? `, ${CS.comments.includingYou}` : ''}`,
          )
          .join(', '),
      }),
    );
  if (input.replies > 0)
    parts.push(
      plural(input.replies, { one: CS.comments.replyOneLabel, other: CS.comments.repliesLabel }),
    );
  return parts.join(' ');
}

type Props = {
  comment: CommentDoc;
  directory: PeopleDirectory;
  viewerId: string | null;
  /** May comment, reply and react (Viewers who are not assigned may not). */
  canInteract: boolean;
  isReply?: boolean;
  replyCount?: number;
  online: boolean;
  nowMs: number;
  onReply(comment: CommentDoc): void;
  onMenu(comment: CommentDoc): void;
  onToggleReaction(comment: CommentDoc, key: ReactionCount['key']): void;
  onShowReactions(comment: CommentDoc): void;
  onCopy(comment: CommentDoc): void;
  onEdit(comment: CommentDoc): void;
  onDelete(comment: CommentDoc): void;
};

/** Between name, time and "Edited": an en space, which browsers don't fold and a line can break at. */
const GAP = '\u2002';

/** One comment (12.4.8): avatar, name · time · Edited, body, reactions, Reply. */
export function CommentRow({
  comment,
  directory,
  viewerId,
  canInteract,
  isReply,
  replyCount = 0,
  online,
  nowMs,
  onReply,
  onMenu,
  onToggleReaction,
  onShowReactions,
  onCopy,
  onEdit,
  onDelete,
}: Props) {
  const author = directory.person(comment.authorId);
  const mine = comment.authorId === viewerId;
  const timeAgo = useTimeAgo();
  const files = useCommentAttachments(comment.attachmentIds);
  // KD-38: a reply or edit started here keeps this row in view when the keyboard opens.
  const dock = useComposerDock();
  const row = React.useRef<ViewNode>(null);
  const markRow = () => dock?.anchor(row.current);

  if (comment.deleted)
    return (
      <View
        testID={TestIds.comments.deletedPlaceholder(comment.id)}
        className={cn('py-2', isReply && 'pl-10')}
      >
        <Text variant="subhead" className="italic text-muted-foreground">
          {CS.comments.deleted}
        </Text>
      </View>
    );

  const sending = comment.createdAtMs == null || comment.pending;
  const time = sending
    ? online
      ? CS.comments.sending
      : CS.comments.waiting
    : timeAgo(comment.createdAtMs as number, nowMs);
  const reactions = reactionSummary(comment, viewerId);
  const nameOf = mentionName(directory);
  // Without words the files are the comment.
  const text =
    spokenText(comment.body, nameOf) ||
    files
      .map((a) =>
        playsInPlace(a) ? fmt(VS.withLength, { length: spokenTime(a.durationMs ?? 0) }) : a.name,
      )
      .join(', ');
  const actions = [
    ...(canInteract ? [{ name: 'reply', label: CS.comments.reply }] : []),
    ...(canInteract ? [{ name: 'react', label: CS.comments.react }] : []),
    ...(comment.body ? [{ name: 'copy', label: CS.comments.copy }] : []),
    ...(mine ? [{ name: 'edit', label: CS.comments.edit }] : []),
    ...(mine ? [{ name: 'delete', label: CS.comments.delete }] : []),
  ];

  return (
    <View ref={row} collapsable={false} className={cn('flex-row gap-3 py-2', isReply && 'pl-10')}>
      <PersonAvatar name={author.name} uri={author.avatarUrl} dormant={author.dormant} size="sm" />
      <View className="flex-1 gap-1">
        <Pressable
          testID={TestIds.comments.row(comment.id)}
          onLongPress={() => {
            markRow();
            onMenu(comment);
          }}
          delayLongPress={350}
          accessible
          accessibilityLabel={commentLabel({
            name: author.label,
            time,
            text,
            edited: comment.edited,
            reactions,
            replies: replyCount,
          })}
          accessibilityActions={actions}
          onAccessibilityAction={(e) => {
            const name = e.nativeEvent.actionName;
            if (name === 'reply' || name === 'edit') markRow();
            switch (name) {
              case 'reply':
                return onReply(comment);
              case 'react':
                return onMenu(comment);
              case 'copy':
                return onCopy(comment);
              case 'edit':
                return onEdit(comment);
              case 'delete':
                return onDelete(comment);
            }
          }}
          className="gap-1"
        >
          {/*
            One text that fills the row. As texts of their own, only as wide as their words, the time
            lost its last one on phones ("just" for "just now"; see withRoom in ui/text.tsx).
          */}
          <View className="flex-row items-center">
            {sending ? (
              <Icon as={Clock} size="sm" scaleWithText className="mr-1 text-muted-foreground" />
            ) : null}
            <Text
              testID={sending ? TestIds.comments.sending(comment.id) : undefined}
              variant="subhead"
              className="flex-1"
            >
              <Text variant="subhead" className="font-semibold">
                {author.label}
              </Text>
              {GAP}
              <Text variant="footnote" className="text-muted-foreground">
                {time}
              </Text>
              {comment.edited ? (
                <>
                  {GAP}
                  <Text variant="footnote" className="text-muted-foreground">
                    {CS.comments.edited}
                  </Text>
                </>
              ) : null}
            </Text>
          </View>
          {comment.body ? <CommentBody body={comment.body} nameOf={nameOf} /> : null}
        </Pressable>
        {files.length ? <CommentAttachments files={files} /> : null}
        {reactions.length ? (
          <View className="flex-row flex-wrap gap-2 pt-1">
            {reactions.map((r) => (
              <Pressable
                key={r.key}
                testID={TestIds.comments.reaction(comment.id, r.key)}
                onPress={canInteract ? () => onToggleReaction(comment, r.key) : undefined}
                onLongPress={() => onShowReactions(comment)}
                hitSlop={8}
                className={cn(
                  'min-h-8 flex-row items-center gap-1 rounded-full bg-muted px-2.5',
                  r.mine && 'border-[1.5px] border-primary',
                )}
                accessibilityRole={canInteract ? 'button' : 'text'}
                accessibilityLabel={reactionChipLabel(r)}
                accessibilityHint={
                  canInteract
                    ? r.mine
                      ? CS.comments.chipHintRemove
                      : CS.comments.chipHintAdd
                    : undefined
                }
              >
                <Text variant="subhead">{r.emoji}</Text>
                <Text variant="subhead" className={cn(r.mine && 'font-semibold')}>
                  {r.count}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {canInteract && !isReply ? (
          <Pressable
            testID={TestIds.comments.reply(comment.id)}
            onPress={() => {
              markRow();
              onReply(comment);
            }}
            hitSlop={8}
            className="min-h-8 self-start justify-center"
            accessibilityRole="button"
            accessibilityLabel={`${CS.comments.reply}, ${author.label}`}
          >
            <Text variant="footnote" className="font-medium text-muted-foreground">
              {CS.comments.reply}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Up to 4 thumbnails, 72 pt, in one row (12.4.8); images open T14, files the system preview. Voice
 * notes play right here, each on its own line (KD-87).
 */
function CommentAttachments({ files }: { files: ReturnType<typeof useCommentAttachments> }) {
  const voices = files.filter(playsInPlace);
  const others = files.filter((a) => !playsInPlace(a));
  const { outbox } = useTaskAttachments();
  return (
    <>
      {others.length > 0 ? <CommentThumbs files={others} /> : null}
      {voices.map((a) => (
        <VoiceNoteRow
          key={a.id}
          inComment
          attachment={a}
          title={VS.title}
          localUri={outbox[a.id]?.fileUri ?? null}
        />
      ))}
    </>
  );
}

function CommentThumbs({ files }: { files: ReturnType<typeof useCommentAttachments> }) {
  const { outbox, openViewer, openFile } = useTaskAttachments();
  return (
    <View className="flex-row gap-2 pt-1">
      {files.slice(0, 4).map((a) => {
        const image = isImageMime(a.mime) && !!a.thumbPath;
        return (
          <Pressable
            key={a.id}
            onPress={() => (image ? openViewer(a.id) : openFile(a))}
            className="active:opacity-80"
            accessibilityRole={image ? 'imagebutton' : 'button'}
            accessibilityLabel={
              image ? fmt(AS.tile.imageLabel, { name: a.name }) : `${AS.menu.open}, ${a.name}`
            }
          >
            {image ? (
              <AttachmentThumb
                path={a.thumbPath}
                localUri={outbox[a.id]?.thumbUri ?? null}
                size={72}
              />
            ) : (
              <View className="h-[72px] w-[72px] justify-between rounded-control bg-muted p-1.5">
                <Icon as={FileIcon} size="md" className="text-muted-foreground" />
                <Text variant="caption" numberOfLines={2}>
                  {a.name}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
