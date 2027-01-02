import * as Haptics from 'expo-haptics';
import {
  ArrowUp,
  Camera,
  Check,
  CircleAlert,
  FileUp,
  Images,
  Mic,
  Paperclip,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, FlatList, Pressable, TextInput, View } from 'react-native';

import { isImageMime } from '@karyavali/shared';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { addComment, COMMENT_WRITE_LABEL, editComment, useWriteErrors } from '@/data';
import { addAttachment, newAttachmentId, type PreparedFile } from '@/data/attachments';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { lengthClock, spokenTime, voiceSupported, VS } from '@/features/voice';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { useInProgress } from '@/lib/in-progress';
import { shortcutHint, useSubmitKeys } from '@/lib/submit-keys';
import { cn } from '@/lib/utils';

import { useComposerDock } from './composer-dock';
import { AS } from '../../attachment-strings';
import { CS } from '../../collab-strings';
import { stripRoom } from '../../domain/attachments';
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
import { AttachmentThumb } from '../attachments/attachment-thumb';
import { fileIcon } from '../attachments/attachment-tile';
import { FileTarget } from '../attachments/file-target';
import { useAttachmentPicker, type AddSource } from '../attachments/use-attachment-picker';
import { OptionMenu, type MenuHandle } from '../option-menu';

import type { TaskRights } from '../../domain/access';
import type { PickedFile } from '../../domain/attachments';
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
  /** After a send (the list scrolls to it). `reply`: it went into a thread, not at the end. */
  onSent?(commentId: string, reply: boolean): void;
};

const ROW_HEIGHT = 56;

/**
 * T3 comment composer (ux-spec 12.4.7), pinned under the task while Comments is selected
 * (KD-38, `DetailScrollWithComposer`). Draft kept per task on the phone; @mentions with an inline suggestion list; reply and edit context; offline sends
 * queue ("Waiting to send"); a refused send returns the text with "Couldn't send…".
 * M2b: paperclip ("Take photo" · "Choose photos" · "Choose file") and a strip of up to 4 files;
 * "Record voice note" is there too, and as a microphone button (KD-87).
 * They upload after the comment text is saved (one storage object, also in the grid).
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
  const dock = useComposerDock();
  const attachMenu = React.useRef<MenuHandle>(null);
  const picker = useAttachmentPicker();
  const [files, setFiles] = React.useState<PreparedFile[]>([]);
  /** How many there are by now, also between two renders: one paste can follow another. */
  const fileCount = React.useRef(0);
  const changeFiles = (next: (current: PreparedFile[]) => PreparedFile[], by: number) => {
    fileCount.current += by;
    setFiles(next);
  };
  const addFile = (file: PreparedFile) => changeFiles((current) => [...current, file], 1);
  // The typed text is kept on the phone; files not sent and the comment answered or edited are not.
  useInProgress(files.length > 0 || context !== null);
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
    if (!context) return;
    // KD-38: keep the comment being answered in view (the field may already have focus).
    dock?.replyStarted();
    // After the frame that shows the composer again if another field had the keyboard.
    requestAnimationFrame(() => input.current?.focus());
  }, [context, dock]);

  const q = mentionQuery(draft.text, cursor);
  const candidates: MentionCandidate[] = q
    ? mentionCandidates({ ...mentionInput, person: (id) => directory.person(id) }, q.query).slice(
        0,
        20,
      )
    : [];
  const left = COMMENT_MAX - draft.text.length;
  const editing = context?.kind === 'edit';
  const hasText = draft.text.trim().length > 0;
  // A photo or a voice note can be the whole comment (12.4.7). Files still being made ready would
  // stay behind (KD-87).
  const canSend = (hasText || (files.length > 0 && !editing)) && !picker.preparing;
  // Attaching needs a live task; never in edit mode (12.4.7).
  // M3: no attachments on Linked tasks (rules).
  const canAttach = !task.archived && !editing && task.kind !== 'mirror';
  const canRecord = canAttach && voiceSupported();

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
        inheritedIds: task.inheritedIds ?? [],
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
      const attachmentIds = files.map(() => newAttachmentId(task.projectId, task.id));
      const id = addComment(task, body, replyTo, attachmentIds);
      // The text is saved first; the files follow (doc, then upload when online).
      files.forEach((file, i) =>
        addAttachment(task, file, { commentId: id, attachmentId: attachmentIds[i] }),
      );
      changeFiles(() => [], -files.length);
      picker.clearErrors();
      clear(key);
      onSent?.(id, replyTo != null);
    }
    setWarning(null);
    setLimitHit(false);
    setCursor(0);
    void Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle?.Light);
  };

  const attach = async (source: AddSource) => {
    const room = stripRoom(files.length);
    if (room === 0) {
      picker.setErrors([AS.errors.tooMany]);
      return;
    }
    await picker.pick(source, {
      max: room,
      onFile: addFile,
    });
  };

  /** Browsers: pasted or dropped on the composer (KD-87). */
  const receive = async (received: PickedFile[]) => {
    const { files: added } = await picker.take(received, {
      room: () => stripRoom(fileCount.current),
      tooMany: AS.errors.tooMany,
      onFile: addFile,
      onPreview: (open) => {
        if (!open) input.current?.focus();
      },
    });
    if (added.length > 0) AccessibilityInfo.announceForAccessibility(AS.drop.commentAdded);
  };

  const cancelContext = () => {
    if (context?.kind === 'edit') setDraft(key, context.before);
    setContext(key, null);
  };

  // Desktop web (KD-3): Enter sends (or picks the first @mention suggestion), Shift+Enter starts a
  // new line, Ctrl/Cmd+Enter always sends.
  const keys = useSubmitKeys({
    onSubmit: (trigger) => {
      const first = candidates[0];
      if (trigger === 'enter' && first) choose(first);
      else send();
    },
  });

  if (!rights.comment)
    return (
      <View className="px-gutter py-3">
        <Text
          testID={TestIds.composer.viewerNote}
          variant="subhead"
          className="text-muted-foreground"
        >
          {CS.viewerNote}
        </Text>
      </View>
    );

  const warnNames = warning
    ? warning.personIds.map((id) => directory.person(id).name).join(', ')
    : '';

  return (
    <View className="overflow-hidden">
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
          <Icon as={CircleAlert} size="sm" className="text-destructive" />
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
            <Icon as={X} size="md" className="text-muted-foreground" />
          </Pressable>
        </View>
      ) : null}

      {files.length > 0 ? (
        <View className="flex-row flex-wrap gap-2 px-3 pt-2">
          {files.map((file, i) => (
            <View key={file.uri} testID={TestIds.composerAttach.item(i)}>
              {file.thumbUri || isImageMime(file.mime) ? (
                <AttachmentThumb path={null} localUri={file.thumbUri ?? file.uri} size={56} />
              ) : file.durationMs ? (
                <View
                  className="min-h-14 flex-row items-center gap-2 rounded-control bg-muted py-1 pl-3 pr-5"
                  accessible
                  accessibilityLabel={fmt(VS.withLength, { length: spokenTime(file.durationMs) })}
                >
                  <Icon as={Mic} size="md" className="text-muted-foreground" />
                  <Text variant="footnote">
                    {fmt(VS.chip, { length: lengthClock(file.durationMs) })}
                  </Text>
                </View>
              ) : (
                <View className="min-h-14 max-w-40 flex-row items-center gap-2 rounded-control bg-muted py-1 pl-3 pr-5">
                  <Icon as={fileIcon(file.mime)} size="md" className="text-muted-foreground" />
                  <Text variant="footnote" numberOfLines={2} className="shrink">
                    {file.name}
                  </Text>
                </View>
              )}
              <Pressable
                testID={TestIds.composerAttach.remove(i)}
                onPress={() => changeFiles((cur) => cur.filter((_, j) => j !== i), -1)}
                hitSlop={8}
                className="absolute -right-2 -top-2 h-7 w-7 items-center justify-center rounded-full bg-foreground"
                accessibilityRole="button"
                accessibilityLabel={fmt(AS.composer.remove, { name: file.name })}
              >
                <Icon as={X} size="sm" className="text-background" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {picker.preparing ? (
        <Text
          testID={TestIds.composerAttach.preparing}
          variant="footnote"
          className="px-4 pt-2 text-muted-foreground"
          accessibilityLiveRegion="polite"
        >
          {AS.preparing}
        </Text>
      ) : null}
      {picker.errors.length > 0 ? (
        <View className="px-4 pt-2" accessibilityLiveRegion="polite">
          {picker.errors.map((line) => (
            <Text key={line} variant="footnote" className="text-destructive">
              {line}
            </Text>
          ))}
        </View>
      ) : null}

      <View className="flex-row items-end gap-2 px-3 py-2">
        {canAttach ? (
          <Pressable
            testID={TestIds.composerAttach.attach}
            onPress={() => attachMenu.current?.present()}
            disabled={picker.busy}
            className="h-12 w-12 items-center justify-center rounded-full"
            accessibilityRole="button"
            accessibilityLabel={AS.composer.attach}
          >
            <Icon as={Paperclip} size="lg" className="text-muted-foreground" />
          </Pressable>
        ) : null}
        {/* While typing the text needs the room; the paperclip's menu has it too. */}
        {canRecord && !hasText ? (
          <Pressable
            testID={TestIds.composerAttach.record}
            onPress={() => void attach('voice')}
            disabled={picker.busy}
            className="-ml-2 h-12 w-12 items-center justify-center rounded-full"
            accessibilityRole="button"
            accessibilityLabel={VS.record}
          >
            <Icon as={Mic} size="lg" className="text-muted-foreground" />
          </Pressable>
        ) : null}
        <TextInput
          ref={input}
          testID={TestIds.composer.field}
          value={draft.text}
          onChangeText={(text) => update(applyTextChange(draft, text))}
          onSelectionChange={(e) => setCursor(e.nativeEvent.selection.end)}
          onFocus={() => dock?.focusChanged(true)}
          onBlur={() => dock?.focusChanged(false)}
          placeholder={CS.composer.placeholder}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={CS.composer.placeholder}
          multiline
          {...keys}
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
          {...shortcutHint('send')}
        >
          <Icon
            as={editing ? Check : ArrowUp}
            size="lg"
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
      {canAttach ? (
        <OptionMenu
          ref={attachMenu}
          title={AS.composer.attach}
          sections={[
            {
              options: [
                {
                  key: 'camera',
                  label: AS.add.takePhoto,
                  icon: Camera,
                  testID: TestIds.composerAttach.camera,
                },
                {
                  key: 'photos',
                  label: AS.add.choosePhotos,
                  icon: Images,
                  testID: TestIds.composerAttach.photos,
                },
                {
                  key: 'file',
                  label: AS.add.chooseFile,
                  icon: FileUp,
                  testID: TestIds.composerAttach.file,
                },
                ...(canRecord
                  ? [
                      {
                        key: 'voice',
                        label: VS.record,
                        icon: Mic,
                        testID: TestIds.composerAttach.voice,
                      },
                    ]
                  : []),
              ],
            },
          ]}
          onSelect={(k) => void attach(k as AddSource)}
        />
      ) : null}
      {picker.element}
      <FileTarget
        testID={TestIds.composerAttach.drop}
        label={AS.drop.comment}
        enabled={canAttach}
        onFiles={(received) => void receive(received)}
      />
    </View>
  );
}
