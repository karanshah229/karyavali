import { Copy, Pencil, Reply, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  groupThreads,
  REACTION_EMOJI,
  REACTION_KEYS,
  reactionSummary,
  type ReactionKey,
} from '@karyavali/shared';

import { PersonAvatar } from '@/components/person-avatar';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose } from '@/components/ui/sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { deleteComment, toggleReaction } from '@/data';
import type { CommentDoc } from '@/data/collab-mappers';
import type { TaskDoc } from '@/data/types';
import { useIsOnline } from '@/hooks/use-network';
import { fmt, plural } from '@/i18n';

import { CommentRow, mentionName, spokenBody } from './comment-row';
import { CS } from '../../collab-strings';
import { copyText } from '../../data/clipboard';
import { fromStoredBody, visibleReplies, visibleThreads } from '../../domain/comment-view';
import { useNow } from '../../hooks/use-now';
import { draftKey, useCommentDrafts } from '../../stores/comment-drafts';

import type { TaskRights } from '../../domain/access';
import type { PeopleDirectory } from '../../hooks/use-people-directory';

type Props = {
  task: TaskDoc;
  comments: readonly CommentDoc[];
  loading: boolean;
  rights: TaskRights;
  directory: PeopleDirectory;
  viewerId: string | null;
};

/**
 * T3 Comments list (ux-spec 12.4.6, 12.4.8): oldest first, latest 20 top-level comments, one
 * level of replies (latest 2 when more than 3), six reactions, long-press menu (reaction row,
 * Reply, Copy text, Edit, Delete for your own). Reactions are not in History.
 */
export function CommentsSection({ task, comments, loading, rights, directory, viewerId }: Props) {
  const nowMs = useNow();
  const online = useIsOnline();
  const insets = useSafeAreaInsets();
  const key = draftKey(task.projectId, task.id);
  const [showAll, setShowAll] = React.useState(false);
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = React.useState<CommentDoc | null>(null);
  const [reactionsOf, setReactionsOf] = React.useState<CommentDoc | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<CommentDoc | null>(null);

  const threads = React.useMemo(() => groupThreads(comments), [comments]);
  const { shown, hidden } = visibleThreads(threads, showAll);
  const canInteract = rights.comment;

  const reply = (c: CommentDoc) => {
    const store = useCommentDrafts.getState();
    store.setContext(key, {
      kind: 'reply',
      comment: { id: c.id, parentCommentId: c.parentCommentId, authorId: c.authorId },
    });
    // Replying to a reply pre-fills an @mention of its author (12.4.8).
    if (c.parentCommentId && c.authorId !== viewerId) {
      const draft = store.drafts[key] ?? { text: '', mentions: [] };
      const name = directory.person(c.authorId).name;
      if (!draft.text.includes(`@${name}`))
        store.setDraft(key, {
          text: `@${name} ${draft.text}`,
          mentions: [{ personId: c.authorId, name }, ...draft.mentions],
        });
    }
  };
  const edit = (c: CommentDoc) => {
    const store = useCommentDrafts.getState();
    const before = store.drafts[key] ?? { text: '', mentions: [] };
    store.setContext(key, {
      kind: 'edit',
      comment: { id: c.id, authorId: c.authorId, deletedAt: c.deletedAt, body: c.body },
      before,
    });
    store.setDraft(
      key,
      fromStoredBody(c.body, (id) => directory.person(id).name),
    );
  };
  const copy = (c: CommentDoc) => copyText(spokenBody(c.body, mentionName(directory)));
  const react = (c: CommentDoc, k: ReactionKey) => toggleReaction(task, c, k);

  const rowProps = {
    directory,
    viewerId,
    canInteract,
    online,
    nowMs,
    onReply: reply,
    onMenu: setMenu,
    onToggleReaction: react,
    onShowReactions: setReactionsOf,
    onCopy: copy,
    onEdit: edit,
    onDelete: setConfirmDelete,
  };

  // The thread sits on one `--card` group like History's entries (KD-10.11): rows at the row
  // inset (32 from the screen edge), `rounded-group` 16. The empty line stays outside, as
  // History's does.
  const skeleton = loading && comments.length === 0;
  const surface = skeleton || hidden > 0 || shown.length > 0;

  return (
    <View testID={TestIds.comments.list}>
      {!skeleton && threads.length === 0 ? (
        <Text
          testID={TestIds.comments.empty}
          variant="subhead"
          className="px-gutter py-3 text-muted-foreground"
        >
          {CS.comments.empty}
        </Text>
      ) : null}

      {surface ? (
        <View className="overflow-hidden rounded-group bg-card py-1">
          {skeleton ? (
            <View testID={TestIds.comments.skeleton} className="gap-3 px-gutter py-2">
              {[0, 1].map((i) => (
                <View key={i} className="flex-row gap-3">
                  <Skeleton className="size-8 rounded-full" />
                  <View className="flex-1 gap-2">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-4 w-4/5" />
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {hidden > 0 ? (
            <Pressable
              testID={TestIds.comments.showEarlier}
              onPress={() => setShowAll(true)}
              className="min-h-12 justify-center px-gutter active:bg-accent"
              accessibilityRole="button"
            >
              <Text className="text-primary">{fmt(CS.comments.showEarlier, { n: hidden })}</Text>
            </Pressable>
          ) : null}

          {shown.map(({ comment, replies }) => {
            const open = expanded.has(comment.id);
            const r = visibleReplies(replies, open);
            return (
              <View key={comment.id} className="px-gutter">
                <CommentRow comment={comment} replyCount={replies.length} {...rowProps} />
                {r.hidden > 0 ? (
                  <Pressable
                    testID={TestIds.comments.showReplies(comment.id)}
                    onPress={() => setExpanded((s) => new Set(s).add(comment.id))}
                    className="min-h-12 justify-center pl-11"
                    accessibilityRole="button"
                  >
                    <Text variant="subhead" className="text-primary">
                      {plural(r.hidden, {
                        one: CS.comments.showReplyOne,
                        other: CS.comments.showReplies,
                      })}
                    </Text>
                  </Pressable>
                ) : null}
                {r.shown.map((reply) => (
                  <CommentRow key={reply.id} comment={reply} isReply {...rowProps} />
                ))}
              </View>
            );
          })}
        </View>
      ) : null}

      <ControlledSheet
        open={menu !== null}
        onClose={() => setMenu(null)}
        accessibilityLabel={CS.comments.menuTitle}
        testID={TestIds.comments.menu}
      >
        <MenuBody
          comment={menu}
          viewerId={viewerId}
          canInteract={canInteract}
          bottom={insets.bottom}
          onDone={() => setMenu(null)}
          onReact={(k) => menu && react(menu, k)}
          onReply={() => menu && reply(menu)}
          onCopy={() => menu && copy(menu)}
          onEdit={() => menu && edit(menu)}
          onDelete={() => menu && setConfirmDelete(menu)}
        />
      </ControlledSheet>

      <ControlledSheet
        open={reactionsOf !== null}
        onClose={() => setReactionsOf(null)}
        accessibilityLabel={CS.comments.reactions}
        testID={TestIds.comments.reactionsSheet}
      >
        <SheetHeader title={CS.comments.reactions} />
        <ScrollView
          style={{ maxHeight: 420 }}
          contentContainerStyle={{ paddingBottom: insets.bottom + 8 }}
        >
          {reactionsOf
            ? reactionSummary(reactionsOf, viewerId).map((r) => (
                <View key={r.key} className="px-4 pb-2">
                  <Text variant="section" role="heading" className="pb-1 pt-2">
                    {`${r.emoji} ${CS.comments.reactionNames[r.key]} · ${r.count}`}
                  </Text>
                  {r.personIds.map((id) => {
                    const p = directory.person(id);
                    return (
                      <View key={id} className="min-h-12 flex-row items-center gap-3">
                        <PersonAvatar name={p.name} uri={p.avatarUrl} size="sm" />
                        <Text>{p.label}</Text>
                      </View>
                    );
                  })}
                </View>
              ))
            : null}
        </ScrollView>
      </ControlledSheet>

      <ConfirmDialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={CS.comments.deleteTitle}
        description={CS.comments.deleteBody}
        confirmLabel={CS.comments.deleteConfirm}
        cancelLabel={CS.comments.cancel}
        destructive
        confirmTestID={TestIds.comments.deleteConfirm}
        cancelTestID={TestIds.comments.deleteCancel}
        onConfirm={() => confirmDelete && deleteComment(task, confirmDelete)}
      />
    </View>
  );
}

function MenuBody({
  comment,
  viewerId,
  canInteract,
  bottom,
  onDone,
  onReact,
  onReply,
  onCopy,
  onEdit,
  onDelete,
}: {
  comment: CommentDoc | null;
  viewerId: string | null;
  canInteract: boolean;
  bottom: number;
  onDone(): void;
  onReact(key: ReactionKey): void;
  onReply(): void;
  onCopy(): void;
  onEdit(): void;
  onDelete(): void;
}) {
  if (!comment) return <View />;
  const mine = comment.authorId === viewerId;
  const myKeys = new Set(comment.reactions?.[viewerId ?? ''] ?? []);
  const run = (fn: () => void) => () => {
    onDone();
    // After the sheet has closed, so the edit focus or the delete alert is shown (sheet-queue).
    runAfterSheetsClose(fn);
  };
  const items = [
    ...(canInteract
      ? [
          {
            key: 'reply',
            label: CS.comments.reply,
            icon: Reply,
            testID: TestIds.comments.menuReply,
            fn: onReply,
          },
        ]
      : []),
    {
      key: 'copy',
      label: CS.comments.copy,
      icon: Copy,
      testID: TestIds.comments.menuCopy,
      fn: onCopy,
    },
    ...(mine
      ? [
          {
            key: 'edit',
            label: CS.comments.edit,
            icon: Pencil,
            testID: TestIds.comments.menuEdit,
            fn: onEdit,
          },
          {
            key: 'delete',
            label: CS.comments.delete,
            icon: Trash2,
            testID: TestIds.comments.menuDelete,
            fn: onDelete,
            destructive: true,
          },
        ]
      : []),
  ];
  return (
    <View style={{ paddingBottom: bottom + 8 }}>
      {canInteract ? (
        <View className="flex-row justify-around px-4 pb-2 pt-1">
          {REACTION_KEYS.map((k) => (
            <Pressable
              key={k}
              testID={TestIds.comments.react(k)}
              onPress={run(() => onReact(k))}
              className={
                myKeys.has(k)
                  ? 'h-12 w-12 items-center justify-center rounded-full border-[1.5px] border-primary bg-card'
                  : 'h-12 w-12 items-center justify-center rounded-full bg-card'
              }
              accessibilityRole="button"
              accessibilityLabel={CS.comments.reactionNames[k]}
              accessibilityState={{ selected: myKeys.has(k) }}
            >
              <Text variant="title3">{REACTION_EMOJI[k]}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {items.map((item) => (
        <Pressable
          key={item.key}
          testID={item.testID}
          onPress={run(item.fn)}
          className="min-h-12 flex-row items-center gap-3 px-4 py-3 active:bg-accent"
          accessibilityRole="button"
          accessibilityLabel={item.label}
        >
          <ItemIcon icon={item.icon} destructive={'destructive' in item && !!item.destructive} />
          <Text
            className={'destructive' in item && item.destructive ? 'text-destructive' : undefined}
          >
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function ItemIcon({ icon, destructive }: { icon: typeof Copy; destructive: boolean }) {
  return (
    <Icon
      as={icon}
      size="md"
      className={destructive ? 'text-destructive' : 'text-muted-foreground'}
    />
  );
}
