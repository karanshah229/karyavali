import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MessageCircle,
  Pencil,
  Send,
  Square,
  SquareCheck,
} from 'lucide-react-native';
import * as React from 'react';
import {
  AccessibilityInfo,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  Share,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  resolveShareTemplate,
  shareTemplateUseAt,
  type ShareTemplateTarget,
} from '@karyavali/shared';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  setShareTemplateUse,
  useShareTemplates,
  useShareTemplateUses,
} from '@/data/share-templates';
import {
  optionById,
  setPreviewTask,
  templateOptions,
} from '@/features/share-templates/domain/templates';
import { shareTemplatesHref } from '@/features/share-templates/navigation';
import { STS } from '@/features/share-templates/strings';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { logShare, useWhatsAppInstalled } from '../data/share';
import {
  genericMessage,
  joinNames,
  messageFor,
  sequenceCurrent,
  sequenceProgress,
  sequenceReducer,
  startSequence,
  whatsAppUrl,
  type ShareRecipient,
  type ShareSequence,
  type ShareSequenceAction,
  type ShareTaskInfo,
} from '../domain/whatsapp-message';
import { shareStrings as SS } from '../share-strings';

export type ShareSheetHandle = {
  /** Opens T11. `only` ticks just these people (invite banner); default: everyone with a number. */
  present(opts?: { only?: readonly string[] }): void;
};

type Props = {
  ref?: React.Ref<ShareSheetHandle>;
  projectId: string;
  taskId: string;
  /** Message fields, formatted by T3. */
  info: ShareTaskInfo;
  /** Every assignee except the viewer, with the viewer's L2 names and numbers. */
  recipients: readonly ShareRecipient[];
  /** Every assignee's name (for "Also assigned"), the viewer included under their profile name. */
  assigneeNames: readonly { personId: string; name: string }[];
  deepLink: string;
  /** Open blockers' titles, read when the sheet opens (overrides `info.blockedBy`). */
  resolveBlockedBy?: () => string[];
  /** The task's status (column) id, for the per-status WhatsApp template (F-4d ix). */
  statusId?: string | null;
};

/** How long "Shared with …" stays before the sheet closes (12.6). */
export const DONE_CLOSE_MS = 1200;
const COPIED_MS = 2000;
const PREVIEW_LINES = 8;

/**
 * T11 Share on WhatsApp (ux-spec 12.6, F5): preview, SEND TO with checkboxes, then one WhatsApp
 * chat per ticked person with "Next: {name}" in between. History records only the people
 * WhatsApp was opened for (callable `recordShare`). WhatsApp not installed: "Share…" opens the
 * system share sheet with the generic message.
 */
export function ShareSheet({ ref, ...props }: Props) {
  const sheet = React.useRef<SheetRef>(null);
  const [session, setSession] = React.useState<{ n: number; only?: readonly string[] }>({ n: 0 });
  const onClose = React.useRef<(() => void) | null>(null);
  React.useImperativeHandle(ref, () => ({
    present: (opts) => {
      setSession((s) => ({ n: s.n + 1, only: opts?.only }));
      sheet.current?.present();
    },
  }));
  return (
    <Sheet
      ref={sheet}
      accessibilityLabel={SS.title}
      maxHeight={0.92}
      onDismiss={() => onClose.current?.()}
    >
      {session.n > 0 ? (
        <ShareBody
          key={session.n}
          {...props}
          only={session.only}
          registerClose={(fn) => {
            onClose.current = fn;
          }}
          close={() => sheet.current?.dismiss()}
        />
      ) : null}
    </Sheet>
  );
}

type BodyProps = Omit<Props, 'ref'> & {
  only?: readonly string[];
  close(): void;
  registerClose(fn: () => void): void;
};

function ShareBody({
  projectId,
  taskId,
  info: baseInfo,
  resolveBlockedBy,
  recipients,
  assigneeNames,
  deepLink,
  only,
  close,
  registerClose,
  statusId = null,
}: BodyProps) {
  const insets = useSafeAreaInsets();
  const installed = useWhatsAppInstalled();
  const [blockedBy] = React.useState(() => resolveBlockedBy?.() ?? baseInfo.blockedBy);
  const info = React.useMemo(() => ({ ...baseInfo, blockedBy }), [baseInfo, blockedBy]);
  const reachable = React.useMemo(() => recipients.filter((r) => !!r.phoneE164), [recipients]);
  const [ticked, setTicked] = React.useState<string[]>(() =>
    reachable.map((r) => r.personId).filter((id) => !only || only.includes(id)),
  );
  const [expanded, setExpanded] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [seq, setSeq] = React.useState<ShareSequence>(() => startSequence([]));
  const dispatch = (action: ShareSequenceAction) => setSeq((s) => sequenceReducer(s, action));
  const [running, setRunning] = React.useState(false);
  const [screenReader, setScreenReader] = React.useState(false);
  const logged = React.useRef(false);
  const left = React.useRef(false);

  const byId = React.useMemo(() => new Map(recipients.map((r) => [r.personId, r])), [recipients]);

  // F-4d ix (D11): the template is task > status > project > global > Detailed; another one can
  // be picked for this share, and "Use for this task" keeps it for the task.
  const ownTemplates = useShareTemplates().data;
  const uses = useShareTemplateUses().data;
  const options = React.useMemo(() => templateOptions(ownTemplates), [ownTemplates]);
  const resolved = resolveShareTemplate(uses, { projectId, statusId, taskId }, (id) =>
    options.some((o) => o.id === id),
  );
  const [chosen, setChosen] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState(false);
  const template = optionById(options, chosen ?? resolved.templateId);
  const taskTarget: ShareTemplateTarget = { scope: 'task', projectId, taskId };
  const taskUse = shareTemplateUseAt(uses, taskTarget);
  const usedForTask = taskUse?.templateId === template.id;
  const toggleUseForTask = () => setShareTemplateUse(taskTarget, usedForTask ? null : template.id);

  const generic = genericMessage(info, assigneeNames, deepLink, template.body);
  const first = ticked.map((id) => byId.get(id)).find((r) => !!r);
  const preview = first ? messageFor(info, first, assigneeNames, deepLink, template.body) : generic;

  // The template editor previews the task last opened here.
  React.useEffect(() => {
    setPreviewTask({
      info,
      greetingName: first?.name ?? '',
      alsoAssigned: assigneeNames.filter((a) => a.personId !== first?.personId).map((a) => a.name),
      deepLink,
      taskTitle: info.title,
    });
  }, [info, first, assigneeNames, deepLink]);

  React.useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled?.()
      ?.then((on) => setScreenReader(!!on))
      .catch(() => undefined);
  }, []);

  // History: once, for the people WhatsApp was opened for (also when the sheet is closed early).
  const record = React.useEffectEvent(() => {
    if (logged.current || seq.opened.length === 0) return;
    logged.current = true;
    logShare({ projectId, taskId, personIds: [...seq.opened] });
  });
  React.useEffect(() => registerClose(() => record()), [registerClose]);

  // Back from WhatsApp: the app becomes active again after going to the background.
  const onAppState = React.useEffectEvent((state: string) => {
    if (state !== 'active') {
      if (running && seq.phase === 'away') left.current = true;
      return;
    }
    if (left.current && seq.phase === 'away') {
      left.current = false;
      dispatch({ type: 'returned' });
    }
  });
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => onAppState(s));
    return () => sub.remove();
  }, []);

  const openFor = (personId: string | null) => {
    const r = personId ? byId.get(personId) : null;
    if (!r) return;
    left.current = false;
    Linking.openURL(
      whatsAppUrl(messageFor(info, r, assigneeNames, deepLink, template.body), r.phoneE164),
    ).catch(() => dispatch({ type: 'failed' }));
  };

  const done = running && seq.phase === 'done';
  React.useEffect(() => {
    if (!done) return;
    record();
    if (seq.opened.length === 0) {
      close();
      return;
    }
    void Haptics.notificationAsync?.(Haptics.NotificationFeedbackType?.Success);
    if (screenReader) return;
    const timer = setTimeout(close, DONE_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [done, screenReader, seq.opened.length, close]);

  const start = () => {
    const queue = ticked.filter((id) => byId.has(id));
    if (queue.length === 0) return;
    const s = startSequence(queue);
    setSeq(s);
    setRunning(true);
    openFor(sequenceCurrent(s));
  };

  const shareSystem = () => {
    void Share.share({ message: generic }).catch(() => undefined);
    close();
  };
  const openPicker = () => {
    void Linking.openURL(whatsAppUrl(generic)).catch(() => undefined);
    close();
  };
  const copy = () => {
    void Clipboard.setStringAsync(generic).then(() => {
      setCopied(true);
      AccessibilityInfo.announceForAccessibility?.(SS.copied);
      setTimeout(() => setCopied(false), COPIED_MS);
    });
  };

  const toggle = (id: string) =>
    setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  const nameOf = (id: string) => byId.get(id)?.name ?? '';
  // ---------- sequence screens ----------
  if (running) {
    return (
      <SequenceView
        seq={seq}
        nameOf={nameOf}
        screenReader={screenReader}
        bottom={insets.bottom}
        onOpen={(s) => {
          dispatch({ type: 'opened' });
          openFor(sequenceCurrent(s));
        }}
        onSkip={() => dispatch({ type: 'skip' })}
        onDone={close}
      />
    );
  }

  const hasOthers = recipients.length > 0;
  const mode: 'system' | 'picker' | 'send' =
    installed === false ? 'system' : !hasOthers ? 'picker' : 'send';
  const primaryLabel =
    mode === 'system'
      ? SS.shareSheet
      : mode === 'picker'
        ? SS.chooseChat
        : ticked.length === 0
          ? SS.chooseSomeone
          : ticked.length === 1
            ? fmt(SS.sendOne, { name: nameOf(ticked[0] ?? '') })
            : fmt(SS.sendMany, { n: ticked.length });
  const primaryDisabled = installed === null || (mode === 'send' && ticked.length === 0);
  const onPrimary = () => {
    if (mode === 'system') shareSystem();
    else if (mode === 'picker') openPicker();
    else start();
  };

  return (
    <View testID={TestIds.share.sheet} style={{ flexShrink: 1, paddingBottom: insets.bottom + 8 }}>
      <View className="min-h-12 flex-row items-center px-2">
        <Button variant="ghost" testID={TestIds.share.cancel} onPress={close}>
          <Text className="text-primary">{SS.cancel}</Text>
        </Button>
        <Text variant="headline" role="heading" className="flex-1 pr-16 text-center">
          {SS.title}
        </Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-4 pb-2">
        <View testID={TestIds.share.preview} className="gap-1 rounded-xl bg-muted p-3">
          <WhatsAppText text={preview} lines={expanded ? undefined : PREVIEW_LINES} />
          {!expanded && preview.split('\n').length > PREVIEW_LINES ? (
            <Pressable
              testID={TestIds.share.previewExpand}
              onPress={() => setExpanded(true)}
              className="min-h-12 justify-center"
              accessibilityRole="button"
            >
              <Text className="text-primary">{SS.showFull}</Text>
            </Pressable>
          ) : null}
        </View>

        <View className="overflow-hidden rounded-xl bg-background">
          <Pressable
            testID={TestIds.shareTemplates.shareRow}
            onPress={() => setPicking((p) => !p)}
            className="min-h-12 flex-row items-center gap-3 px-3 py-3 active:bg-accent"
            accessibilityRole="button"
            accessibilityState={{ expanded: picking }}
            accessibilityLabel={`${STS.template}, ${template.name}`}
          >
            <Text className="flex-1">{STS.template}</Text>
            <Text variant="muted">{template.name}</Text>
            <Icon
              as={picking ? ChevronUp : ChevronDown}
              size={18}
              className="text-muted-foreground"
            />
          </Pressable>
          {picking ? (
            <>
              {options.map((o) => {
                const on = o.id === template.id;
                return (
                  <Pressable
                    key={o.id}
                    testID={TestIds.shareTemplates.shareOption(o.id)}
                    onPress={() => setChosen(o.id)}
                    className="min-h-12 flex-row items-center gap-3 py-3 pl-6 pr-3 active:bg-accent"
                    role="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={[o.name, o.builtin ? STS.builtIn : null]
                      .filter(Boolean)
                      .join(', ')}
                  >
                    <View className="flex-1">
                      <Text>{o.name}</Text>
                      {o.builtin ? <Text variant="muted">{STS.builtIn}</Text> : null}
                    </View>
                    {on ? <Icon as={Check} size={20} className="text-primary" /> : null}
                  </Pressable>
                );
              })}
              <Pressable
                testID={TestIds.shareTemplates.shareUseForTask}
                onPress={toggleUseForTask}
                className="min-h-12 flex-row items-center gap-3 px-3 py-3 active:bg-accent"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: usedForTask }}
                accessibilityLabel={STS.useForTask}
              >
                <Icon
                  as={usedForTask ? SquareCheck : Square}
                  size={22}
                  className={usedForTask ? 'text-primary' : 'text-muted-foreground'}
                />
                <Text className="flex-1">{STS.useForTask}</Text>
              </Pressable>
              <ActionRow
                testID={TestIds.shareTemplates.shareManage}
                icon={Pencil}
                label={STS.manage}
                onPress={() => {
                  close();
                  router.push(shareTemplatesHref());
                }}
              />
            </>
          ) : null}
        </View>

        {hasOthers && installed !== false ? (
          <View className="gap-1">
            <Text variant="section" role="heading">
              {SS.sendTo}
            </Text>
            <View className="overflow-hidden rounded-xl bg-background">
              {recipients.map((r) => {
                const usable = !!r.phoneE164;
                const on = ticked.includes(r.personId);
                const subtitle = !usable ? SS.noPhone : r.dormant ? SS.dormant : null;
                return (
                  <Pressable
                    key={r.personId}
                    testID={TestIds.share.row(r.personId)}
                    disabled={!usable}
                    onPress={() => toggle(r.personId)}
                    className={cn(
                      'min-h-14 flex-row items-center gap-3 px-3 py-2 active:bg-accent',
                      !usable && 'opacity-50',
                    )}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: !usable }}
                    accessibilityLabel={[r.name, subtitle].filter(Boolean).join(', ')}
                  >
                    <PersonAvatar name={r.name} size="md" dormant={r.dormant} />
                    <View className="flex-1">
                      <Text>{r.name}</Text>
                      {subtitle ? (
                        <Text variant="footnote" className="text-muted-foreground">
                          {subtitle}
                        </Text>
                      ) : null}
                    </View>
                    {usable ? (
                      <Icon
                        as={on ? SquareCheck : Square}
                        size={24}
                        className={on ? 'text-primary' : 'text-muted-foreground'}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View className="overflow-hidden rounded-xl bg-background">
          {hasOthers && installed !== false ? (
            <ActionRow
              testID={TestIds.share.withoutPerson}
              icon={MessageCircle}
              label={SS.withoutPerson}
              onPress={openPicker}
            />
          ) : null}
          <ActionRow
            testID={TestIds.share.copy}
            icon={Copy}
            label={SS.copy}
            onPress={copy}
            trailing={
              copied ? (
                <Text testID={TestIds.share.copied} className="text-muted-foreground">
                  {SS.copied}
                </Text>
              ) : null
            }
          />
        </View>
      </ScrollView>
      <View className="px-4 pt-2">
        <Button testID={TestIds.share.send} disabled={primaryDisabled} onPress={onPrimary}>
          <Icon as={Send} size={18} className="text-primary-foreground" />
          <Text>{primaryLabel}</Text>
        </Button>
      </View>
    </View>
  );
}

function SequenceView({
  seq,
  nameOf,
  screenReader,
  bottom,
  onOpen,
  onSkip,
  onDone,
}: {
  seq: ShareSequence;
  nameOf(id: string): string;
  screenReader: boolean;
  bottom: number;
  onOpen(seq: ShareSequence): void;
  onSkip(): void;
  onDone(): void;
}) {
  if (seq.phase === 'done') {
    return (
      <View
        testID={TestIds.share.done}
        className="items-center gap-4 px-4 pt-4"
        style={{ paddingBottom: bottom + 16 }}
        accessibilityLiveRegion="polite"
      >
        <Text variant="headline" className="text-center">
          {fmt(SS.sharedWith, { names: joinNames(seq.opened.map(nameOf)) })}
        </Text>
        {screenReader ? (
          <Button onPress={onDone} className="self-stretch">
            <Text>{SS.done}</Text>
          </Button>
        ) : null}
      </View>
    );
  }
  const current = sequenceCurrent(seq);
  return (
    <View
      testID={TestIds.share.sheet}
      className="gap-3 px-4 pt-4"
      style={{ paddingBottom: bottom + 16 }}
    >
      <Text testID={TestIds.share.progress} variant="footnote" className="text-muted-foreground">
        {sequenceProgress(seq)}
      </Text>
      {seq.phase === 'next' && current ? (
        <>
          <Text testID={TestIds.share.next} variant="headline" accessibilityLiveRegion="polite">
            {fmt(SS.next, { name: nameOf(current) })}
          </Text>
          <Button testID={TestIds.share.nextOpen} onPress={() => onOpen(seq)}>
            <Text>{SS.openWhatsApp}</Text>
          </Button>
          <Button variant="ghost" testID={TestIds.share.nextSkip} onPress={onSkip}>
            <Text className="text-primary">{SS.skip}</Text>
          </Button>
        </>
      ) : null}
    </View>
  );
}

function ActionRow({
  testID,
  icon,
  label,
  onPress,
  trailing,
}: {
  testID: string;
  icon: typeof Copy;
  label: string;
  onPress(): void;
  trailing?: React.ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 px-3 py-3 active:bg-accent"
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon as={icon} size={20} className="text-primary" />
      <Text className="flex-1 text-primary">{label}</Text>
      {trailing}
    </Pressable>
  );
}

/** WhatsApp markup shown as text: `*bold*` segments in bold. */
export function WhatsAppText({ text, lines }: { text: string; lines?: number }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <Text variant="subhead" numberOfLines={lines}>
      {parts.map((p, i) =>
        /^\*[^*\n]+\*$/.test(p) ? (
          <Text key={i} variant="subhead" className="font-semibold">
            {p.slice(1, -1)}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}
