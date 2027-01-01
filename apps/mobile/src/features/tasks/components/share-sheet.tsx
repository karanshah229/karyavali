import * as Clipboard from 'expo-clipboard';
import { Copy, MessageCircle, Send } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Linking, ScrollView, Share, View } from 'react-native';

import {
  resolveShareTemplate,
  shareTemplateUseAt,
  shareVariablesIn,
  type ShareTemplateTarget,
} from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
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
import { STS } from '@/features/share-templates/strings';
import { fmt } from '@/i18n';

import { SequenceView, LINK_MAX, SharePreview, useShareSequence } from './share-parts';
import { ShareTemplateRow } from './share-template-row';
import { logShare, useWhatsAppInstalled } from '../data/share';
import {
  genericMessage,
  joinNames,
  messageFor,
  whatsAppUrl,
  withSubtasksThatFit,
  type ShareRecipient,
  type ShareTaskInfo,
} from '../domain/whatsapp-message';
import { shareStrings as SS } from '../share-strings';

import type { ShareSubtasks } from '../hooks/use-share-subtasks';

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
  /** For templates with the subtasks (KD-98). Followed while the sheet is open. */
  subtasks: ShareSubtasks;
  /** The task's status (column) id, for the per-status WhatsApp template (F-4d ix). */
  statusId?: string | null;
  /** After the sheet has closed; `shared` = WhatsApp or the share sheet was opened from it. */
  onClose?(shared: boolean): void;
};

const COPIED_MS = 2000;

/**
 * T11 Share on WhatsApp (ux-spec 12.6, F5): preview, SEND TO with checkboxes, then one WhatsApp
 * chat per ticked person with "Next: {name}" in between. History records only the people
 * WhatsApp was opened for (callable `recordShare`). WhatsApp not installed: "Share" opens the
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
  subtasks,
  recipients,
  assigneeNames,
  deepLink,
  only,
  close,
  registerClose,
  statusId = null,
  onClose,
}: BodyProps) {
  const installed = useWhatsAppInstalled();
  const [blockedBy] = React.useState(() => resolveBlockedBy?.() ?? baseInfo.blockedBy);
  const reachable = React.useMemo(() => recipients.filter((r) => !!r.phoneE164), [recipients]);
  const [ticked, setTicked] = React.useState<string[]>(() =>
    reachable.map((r) => r.personId).filter((id) => !only || only.includes(id)),
  );
  const [copied, setCopied] = React.useState(false);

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
  const templateId = chosen ?? resolved.templateId;
  const template = React.useMemo(() => optionById(options, templateId), [options, templateId]);
  const taskTarget: ShareTemplateTarget = { scope: 'task', projectId, taskId };
  const taskUse = shareTemplateUseAt(uses, taskTarget);
  const usedForTask = taskUse?.templateId === template.id;
  const toggleUseForTask = () => setShareTemplateUse(taskTarget, usedForTask ? null : template.id);

  const body = template.body;
  const info = React.useMemo(() => {
    const all = { ...baseInfo, blockedBy, subtasks: subtasks.titles };
    const longest = (i: ShareTaskInfo) =>
      Math.max(
        whatsAppUrl(genericMessage(i, assigneeNames, deepLink, body)).length,
        ...reachable.map(
          (r) => whatsAppUrl(messageFor(i, r, assigneeNames, deepLink, body), r.phoneE164).length,
        ),
      );
    return withSubtasksThatFit(all, longest, LINK_MAX);
  }, [baseInfo, blockedBy, subtasks.titles, reachable, assigneeNames, deepLink, body]);
  const saysSubtasks = shareVariablesIn(body).includes('subtasks');
  const waiting = saysSubtasks && subtasks.waiting;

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

  const sequence = useShareSequence({
    urlOf: (personId) => {
      const r = byId.get(personId);
      return r
        ? whatsAppUrl(messageFor(info, r, assigneeNames, deepLink, template.body), r.phoneE164)
        : null;
    },
    // History: only the people WhatsApp was opened for.
    record: (opened) => logShare({ projectId, taskId, personIds: [...opened] }),
    close,
    registerClose,
    onClose,
  });
  const start = () => sequence.start(ticked.filter((id) => byId.has(id)));

  const shareSystem = () => {
    void Share.share({ message: generic }).catch(() => undefined);
    sequence.sent();
    close();
  };
  const openPicker = () => {
    void Linking.openURL(whatsAppUrl(generic)).catch(() => undefined);
    sequence.sent();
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
  if (sequence.running) {
    return (
      <SequenceView
        sequence={sequence}
        nextLabel={(id) => fmt(SS.next, { name: nameOf(id) })}
        doneLabel={(opened) => fmt(SS.sharedWith, { names: joinNames(opened.map(nameOf)) })}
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
  const primaryDisabled = waiting || installed === null || (mode === 'send' && ticked.length === 0);
  const onPrimary = () => {
    if (mode === 'system') shareSystem();
    else if (mode === 'picker') openPicker();
    else start();
  };

  return (
    <View testID={TestIds.share.sheet} style={{ flexShrink: 1 }}>
      <SheetHeader
        title={SS.title}
        onClose={close}
        closeLabel={SS.cancel}
        closeTestID={TestIds.share.cancel}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-4 pb-2">
        <SharePreview text={preview} />

        <ShareTemplateRow
          choices={options.map((o) => ({ ...o, subtitle: o.builtin ? STS.builtIn : null }))}
          selected={template}
          onPick={setChosen}
          close={close}
        >
          <ListRow
            testID={TestIds.shareTemplates.shareUseForTask}
            title={STS.useForTask}
            switch={{ checked: usedForTask, onCheckedChange: () => toggleUseForTask() }}
          />
        </ShareTemplateRow>

        {hasOthers && installed !== false ? (
          <ListSection header={SS.sendTo}>
            {recipients.map((r) => {
              const usable = !!r.phoneE164;
              return (
                <ListRow
                  key={r.personId}
                  testID={TestIds.share.row(r.personId)}
                  avatar={<PersonAvatar name={r.name} size="md" dormant={r.dormant} />}
                  title={r.name}
                  subtitle={!usable ? SS.noPhone : r.dormant ? SS.dormant : null}
                  selected={ticked.includes(r.personId)}
                  selectionRole="checkbox"
                  disabled={!usable}
                  onPress={() => toggle(r.personId)}
                />
              );
            })}
          </ListSection>
        ) : null}

        <ListSection
          footer={saysSubtasks && subtasks.incomplete ? SS.subtasksMissing : null}
          footerTestID={TestIds.share.note}
        >
          {hasOthers && installed !== false ? (
            <ListRow
              testID={TestIds.share.withoutPerson}
              icon={MessageCircle}
              primary
              title={SS.withoutPerson}
              disabled={waiting}
              onPress={openPicker}
            />
          ) : null}
          <ListRow
            testID={TestIds.share.copy}
            icon={Copy}
            primary
            title={SS.copy}
            disabled={waiting}
            onPress={copy}
            trailing={
              copied ? (
                <Text testID={TestIds.share.copied} className="text-muted-foreground">
                  {SS.copied}
                </Text>
              ) : null
            }
          />
        </ListSection>
      </ScrollView>
      <SheetFooter>
        <Button testID={TestIds.share.send} disabled={primaryDisabled} onPress={onPrimary}>
          <Icon as={Send} size="md" className="text-primary-foreground" />
          <Text>{primaryLabel}</Text>
        </Button>
      </SheetFooter>
    </View>
  );
}
