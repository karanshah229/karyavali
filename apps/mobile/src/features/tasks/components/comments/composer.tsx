import * as Haptics from 'expo-haptics';
import { ArrowUp, Check, CircleAlert, X } from 'lucide-react-native';
import * as React from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { addComment, COMMENT_WRITE_LABEL, editComment, useWriteErrors } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { CS } from '../../collab-strings';
import {
  applyTextChange,
  COMMENT_MAX,
  COUNTER_FROM,
  fromStoredBody,
  insertMention,
  MAX_MENTIONS,
  mentionedIds,
  mentionQuery,
  toStoredBody,
  type ComposerState,
} from '../../domain/comment-view';
import {
  mentionCandidates,
  mentionWarning,
  MENTION_ROWS,
  type MentionCandidate,
  type MentionInput,
  type MentionWarning,
} from '../../domain/mention-people';
import {
  draftKey,
  useCommentDrafts,
  useComposerContext,
  useDraft,
} from '../../stores/comment-drafts';

import type { TaskRights } from '../../domain/access';
import type { PeopleDirectory } from '../../hooks/use-people-directory';

type Props = {
  task: TaskDoc;
  project: ProjectDoc | null;
  rights: TaskRights;
  directory: PeopleDirectory;
  viewerId: string | null;
  mentionInput: Omit<MentionInput, 'person'>;
  /** Owner "Add to project and send". */
  onAddToProject(personIds: string[]): void;
  /** After a send (the list scrolls to it). */
  onSent?(commentId: string): void;
};

const ROW_HEIGHT = 56;

/**
 * T3 comment composer (ux-spec 12.4.7), pinned under the Comments list. Draft kept per task on
 * the phone; @mentions with an inline suggestion list; reply and edit context; offline sends
 * queue ("Waiting to send"); a refused send returns the text with "Couldn't send…".
 * M2a: no paperclip (attachments arrive in M2b).
 */
export function Composer({
  task,
  project,
  rights,
  directory,
  viewerId,
  mentionInput,
  onAddToProject,
  onSent,
}: Props) {
  const { colors } = useColorScheme();
  const key = draftKey(task.projectId, task.id);
  const draft = useDraft(key);
  const context = useComposerContext(key);
  const { setDraft, setContext, setLastSent, clear } = useCommentDrafts.getState();
  const [cursor, setCursor] = React.useState(draft.text.length);
  const [warning, setWarning] = React.useState<MentionWarning | null>(null);
  const [limitHit, setLimitHit] = React.useState(false);
  const [rejected, setRejected] = React.useState(false);
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const nameOfRef = React.useRef((id: string) => directory.person(id).name);
  React.useEffect(() => {
    nameOfRef.current = (id: string) => directory.person(id).name;
  }, [directory]);

  // A refused send (access lost): give the text back and say so (F4). Subscribes to the write
  // errors store and reacts in its callback.
  React.useEffect(
    () =>
      useWriteErrors.subscribe((state) => {
        const refused = state.errors.filter(
          (e) => e.taskId === task.id && e.label === COMMENT_WRITE_LABEL,
        );
        if (refused.length === 0) return;
        const drafts = useCommentDrafts.getState();
        const body = drafts.lastSent[key];
        if (body && !(drafts.drafts[key]?.text ?? '').trim())
          drafts.setDraft(key, fromStoredBody(body, nameOfRef.current));
        setRejected(true);
        refused.forEach((e) => state.dismiss(e.id));
      }),
    [task.id, key],
  );

  // Focus the field when a reply or edit starts.
  React.useEffect(() => {
    if (context) input.current?.focus();
  }, [context]);

  if (!rights.comment)
    return (
      <View className="border-t border-border bg-background px-4 py-3">
        <Text
          testID={TestIds.composer.viewerNote}
          variant="subhead"
          className="text-muted-foreground"
        >
          {CS.viewerNote}
        </Text>
      </View>
    );

  const q = mentionQuery(draft.text, cursor);
  const candidates: MentionCandidate[] = q
    ? mentionCandidates({ ...mentionInput, person: (id) => directory.person(id) }, q.query).slice(
        0,
        20,
      )
    : [];
  const left = COMMENT_MAX - draft.text.length;
  const canSend = draft.text.trim().length > 0;
  const editing = context?.kind === 'edit';

  const update = (next: ComposerState) => {
    setDraft(key, next);
    setWarning(null);
    setRejected(false);
  };

  const choose = (c: MentionCandidate) => {
    if (!q) return;
    if (draft.mentions.length >= MAX_MENTIONS) {
      setLimitHit(true);
      return;
    }
    const next = insertMention(draft, q.start, cursor, { personId: c.personId, name: c.name });
    update({ text: next.text, mentions: next.mentions });
    setCursor(next.cursor);
  };

  const send = (skipWarning = false) => {
    if (!canSend) return;
    const body = toStoredBody(draft);
    if (!skipWarning) {
      const w = mentionWarning({
        mentionedIds: mentionedIds(draft),
        viewerId,
        taskOnly: rights.taskOnlyView,
        isOwner: rights.isOwner,
        personal: project?.personal === true,
        memberIds: project?.memberIds ?? [],
        assigneeIds: task.assigneeIds,
        responsibleIds: task.responsibleIds ?? [],
      });
      if (w) {
        setWarning(w);
        return;
      }
    }
    if (context?.kind === 'edit') {
      editComment(task, context.comment, body);
      clear(key);
    } else {
      const replyTo = context?.kind === 'reply' ? context.comment : null;
      setLastSent(key, body);
      const id = addComment(task, body, replyTo);
      clear(key);
      onSent?.(id);
    }
    setWarning(null);
    setLimitHit(false);
    setCursor(0);
    void Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle?.Light);
  };

  const cancelContext = () => {
    if (context?.kind === 'edit') setDraft(key, context.before);
    setContext(key, null);
  };

  const warnNames = warning
    ? warning.personIds.map((id) => directory.person(id).name).join(', ')
    : '';

  return (
    <View className="border-t border-border bg-background">
      {q && candidates.length > 0 ? (
        <View
          testID={TestIds.composer.mentionList}
          className="border-b border-border bg-card"
          style={{ maxHeight: ROW_HEIGHT * MENTION_ROWS }}
          accessibilityLabel={CS.composer.mentionList}
        >
          <FlatList
            data={candidates}
            keyExtractor={(c) => c.personId}
            keyboardShouldPersistTaps="always"
            renderItem={({ item }) => (
              <Pressable
                testID={TestIds.composer.mention(item.personId)}
                onPress={() => choose(item)}
                className="flex-row items-center gap-3 px-4 active:bg-accent"
                style={{ minHeight: ROW_HEIGHT }}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${CS.composer.mentionSubtitle[item.subtitle]}`}
              >
                <PersonAvatar
                  name={item.name}
                  uri={item.avatarUrl}
                  dormant={item.dormant}
                  size="sm"
                />
                <View className="flex-1">
                  <Text numberOfLines={1}>{item.name}</Text>
                  <Text variant="footnote" className="text-muted-foreground">
                    {CS.composer.mentionSubtitle[item.subtitle]}
                  </Text>
                </View>
              </Pressable>
            )}
          />
        </View>
      ) : null}

      {warning ? (
        <View testID={TestIds.composer.mentionWarning} className="gap-2 bg-muted px-4 py-3">
          <Text variant="subhead">
            {fmt(
              warning.kind === 'owner'
                ? CS.composer.cantSeeOwner
                : warning.kind === 'cantSee'
                  ? CS.composer.cantSee
                  : CS.composer.maySee,
              { name: warnNames },
            )}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {warning.kind === 'owner' ? (
              <Button
                variant="outline"
                testID={TestIds.composer.mentionAddSend}
                onPress={() => {
                  onAddToProject(warning.personIds);
                  send(true);
                }}
              >
                <Text>{CS.composer.addAndSend}</Text>
              </Button>
            ) : null}
            <Button
              variant="outline"
              testID={TestIds.composer.mentionSendAnyway}
              onPress={() => send(true)}
            >
              <Text>{CS.composer.sendAnyway}</Text>
            </Button>
            {warning.kind !== 'owner' ? (
              <Button
                variant="ghost"
                testID={TestIds.composer.mentionEdit}
                onPress={() => {
                  setWarning(null);
                  input.current?.focus();
                }}
              >
                <Text>{CS.composer.edit}</Text>
              </Button>
            ) : null}
          </View>
        </View>
      ) : null}

      {rejected ? (
        <View
          testID={TestIds.composer.error}
          className="flex-row items-center gap-2 bg-destructive-tint px-4 py-2"
          accessibilityRole="alert"
        >
          <Icon as={CircleAlert} size={16} className="text-destructive" />
          <Text variant="subhead" className="flex-1 text-destructive">
            {CS.composer.rejected}
          </Text>
        </View>
      ) : null}

      {limitHit ? (
        <Text variant="footnote" className="px-4 pt-2 text-muted-foreground">
          {CS.composer.tooManyMentions}
        </Text>
      ) : null}

      {context ? (
        <View
          testID={TestIds.composer.contextBar}
          className="flex-row items-center gap-2 pl-4 pr-1 pt-1"
        >
          <Text variant="footnote" className="flex-1 text-muted-foreground" numberOfLines={1}>
            {context.kind === 'edit'
              ? CS.composer.editing
              : fmt(CS.composer.replyingTo, {
                  name: directory.person(context.comment.authorId).label,
                })}
          </Text>
          <Pressable
            testID={TestIds.composer.contextCancel}
            onPress={cancelContext}
            className="h-12 w-12 items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={CS.composer.cancelContext}
          >
            <Icon as={X} size={18} className="text-muted-foreground" />
          </Pressable>
        </View>
      ) : null}

      <View className="flex-row items-end gap-2 px-3 py-2">
        <TextInput
          ref={input}
          testID={TestIds.composer.field}
          value={draft.text}
          onChangeText={(text) => update(applyTextChange(draft, text))}
          onSelectionChange={(e) => setCursor(e.nativeEvent.selection.end)}
          placeholder={CS.composer.placeholder}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={CS.composer.placeholder}
          multiline
          maxLength={COMMENT_MAX}
          className="max-h-32 min-h-12 flex-1 rounded-3xl border border-input bg-card px-4 py-3 text-foreground ios:text-body-ios android:text-body-android"
        />
        <Pressable
          testID={TestIds.composer.send}
          onPress={() => send()}
          disabled={!canSend}
          className={cn(
            'h-12 w-12 items-center justify-center rounded-full',
            canSend ? 'bg-primary' : 'bg-muted',
          )}
          accessibilityRole="button"
          accessibilityLabel={editing ? CS.composer.save : CS.composer.send}
          accessibilityState={{ disabled: !canSend }}
        >
          <Icon
            as={editing ? Check : ArrowUp}
            size={22}
            className={canSend ? 'text-primary-foreground' : 'text-muted-foreground'}
          />
        </Pressable>
      </View>
      {draft.text.length > COUNTER_FROM ? (
        <Text
          testID={TestIds.composer.counter}
          variant="footnote"
          className="px-4 pb-2 text-right text-muted-foreground"
        >
          {fmt(CS.composer.left, { n: left })}
        </Text>
      ) : null}
    </View>
  );
}
