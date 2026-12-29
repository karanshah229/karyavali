import * as Clipboard from 'expo-clipboard';
import { Copy, MessageCircle, Send } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Linking, Platform, ScrollView, Share, View } from 'react-native';

import { splitShareTemplate } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { PersonAvatar } from '@/components/person-avatar';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useShareTemplates } from '@/data/share-templates';
import { templateOptions } from '@/features/share-templates/domain/templates';
import { STS } from '@/features/share-templates/strings';
import { fmt, formatNumber, plural } from '@/i18n';

import { SequenceView, SharePreview, useShareSequence } from './share-parts';
import { ShareTemplateRow } from './share-template-row';
import { logShares, useWhatsAppInstalled } from '../data/share';
import {
  SHARE_URL_MAX,
  shareListFor,
  shareListText,
  shareRecords,
  tasksByPerson,
  type ShareListTask,
  type ShareStop,
} from '../domain/share-list';
import { joinNames, whatsAppUrl, type ShareRecipient } from '../domain/whatsapp-message';
import { shareStrings as SS } from '../share-strings';

type Props = {
  tasks: readonly ShareListTask[];
  viewerId: string;
  /** A person with the viewer's name and number for them. */
  recipientOf(personId: string): ShareRecipient;
  /** Lines about ticked tasks that are not in any message. */
  notes?: readonly string[];
  /** Another template was picked: its body, or null for the simple list. */
  onTemplate?(body: string | null): void;
  /** Something the template says is still being read: nothing can be sent yet. */
  waiting?: boolean;
  /** After the sheet has closed; `shared` = WhatsApp or the share sheet was opened from it. */
  onClose(shared: boolean): void;
};

/** The choice the sheet starts with; not a template, so it can't be edited or copied. */
const SIMPLE_LIST = 'list';
const COPIED_MS = 2000;
const URL_MAX = Platform.OS === 'web' ? SHARE_URL_MAX.web : SHARE_URL_MAX.phone;

/**
 * Share on WhatsApp for several tasks (KD-89, ux-spec 9.9a): as T11, but each person gets one
 * message with only their tasks. A list too long for a WhatsApp link goes as numbered messages, and
 * the sheet says so. It starts with the simple list, whatever template single tasks use; another
 * one can be picked for this share (KD-98). Opens when it is mounted.
 */
export function ShareListSheet({ onClose, ...props }: Props) {
  const [visible, setVisible] = React.useState(true);
  const closed = React.useRef<(() => void) | null>(null);
  const close = React.useCallback(() => setVisible(false), []);
  return (
    <ControlledSheet
      open={visible}
      onClose={() => {
        setVisible(false);
        closed.current?.();
      }}
      accessibilityLabel={SS.title}
    >
      <ShareListBody
        {...props}
        onClose={onClose}
        close={close}
        registerClose={(fn) => {
          closed.current = fn;
        }}
      />
    </ControlledSheet>
  );
}

type BodyProps = Props & {
  close(): void;
  registerClose(fn: () => void): void;
};

function ShareListBody({
  tasks,
  viewerId,
  recipientOf,
  notes = [],
  onTemplate,
  waiting = false,
  onClose,
  close,
  registerClose,
}: BodyProps) {
  const installed = useWhatsAppInstalled();
  // Personal templates are not tied to a project, so all of them fit tasks of several projects.
  const ownTemplates = useShareTemplates().data;
  const options = React.useMemo(() => templateOptions(ownTemplates), [ownTemplates]);
  const [picked, setPicked] = React.useState(SIMPLE_LIST);
  const template = options.find((o) => o.id === picked) ?? null;
  const body = template?.body ?? null;
  const people = React.useMemo(
    () =>
      [...tasksByPerson(tasks, viewerId)].map(([personId, theirs]) => {
        const recipient = recipientOf(personId);
        return {
          recipient,
          tasks: theirs,
          list: shareListFor(theirs, recipient, URL_MAX, { body }),
        };
      }),
    [tasks, viewerId, recipientOf, body],
  );
  const anyone = React.useMemo(() => shareListFor(tasks, null, URL_MAX, { body }), [tasks, body]);
  const current = React.useMemo(
    () =>
      new Map(
        [anyone, ...people.map((p) => p.list)].flatMap((l) => l.stops).map((s) => [s.key, s]),
      ),
    [anyone, people],
  );
  // Kept while sending: a name that changes meanwhile must not cut a list in other places.
  const [sending, setSending] = React.useState<typeof current | null>(null);
  const stops = sending ?? current;
  const [ticked, setTicked] = React.useState<string[]>(() =>
    people.filter((p) => p.recipient.phoneE164).map((p) => p.recipient.personId),
  );
  const [copied, setCopied] = React.useState(false);

  const stopsOf = (keys: readonly string[]) =>
    keys.map((k) => stops.get(k)).filter((s): s is ShareStop => !!s);
  const sequence = useShareSequence({
    urlOf: (key) => {
      const stop = stops.get(key);
      return stop ? whatsAppUrl(stop.text, stop.recipient?.phoneE164) : null;
    },
    record: (opened) => logShares(shareRecords(stopsOf(opened))),
    close,
    registerClose,
    onClose,
  });

  const chosen = people.filter((p) => ticked.includes(p.recipient.personId));
  const hasOthers = people.length > 0;
  const mode: 'system' | 'picker' | 'send' =
    installed === false ? 'system' : !hasOthers ? 'picker' : 'send';

  if (sequence.running) {
    return (
      <SequenceView
        sequence={sequence}
        nextLabel={(key) => {
          const stop = stops.get(key);
          if (!stop) return '';
          const vars = {
            name: stop.recipient?.name ?? '',
            part: formatNumber(stop.part),
            parts: formatNumber(stop.parts),
          };
          if (!stop.recipient) return fmt(SS.list.nextChat, vars);
          return fmt(stop.parts > 1 ? SS.list.nextPart : SS.next, vars);
        }}
        doneLabel={(opened) => {
          const names = new Map(
            stopsOf(opened).flatMap(({ recipient: r }) => (r ? [[r.personId, r.name]] : [])),
          );
          return names.size > 0
            ? fmt(SS.sharedWith, { names: joinNames([...names.values()]) })
            : SS.done;
        }}
        onDone={close}
      />
    );
  }

  const start = (list: readonly ShareStop[]) => {
    setSending(current);
    sequence.start(list.map((s) => s.key));
  };
  const openPicker = () => {
    const [first] = anyone.stops;
    if (anyone.stops.length > 1 || !first) return start(anyone.stops);
    void Linking.openURL(whatsAppUrl(first.text)).catch(() => undefined);
    sequence.sent();
    close();
  };
  const text = shareListText(tasks, body);
  const onPrimary = () => {
    if (mode === 'send') start(chosen.flatMap((p) => p.list.stops));
    else if (mode === 'picker') openPicker();
    else {
      void Share.share({ message: text }).catch(() => undefined);
      sequence.sent();
      close();
    }
  };
  const primaryLabel =
    mode === 'system'
      ? SS.shareSheet
      : mode === 'picker'
        ? SS.chooseChat
        : chosen.length === 0
          ? SS.chooseSomeone
          : chosen.length === 1
            ? fmt(SS.sendOne, { name: chosen[0]?.recipient.name ?? '' })
            : fmt(SS.sendMany, { n: formatNumber(chosen.length) });
  const copy = () => {
    void Clipboard.setStringAsync(text).then(() => {
      setCopied(true);
      AccessibilityInfo.announceForAccessibility?.(SS.copied);
      setTimeout(() => setCopied(false), COPIED_MS);
    });
  };
  const toggle = (id: string) =>
    setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  const messages = (n: number) =>
    n > 1 ? plural(n, { one: SS.list.messagesOne, other: SS.list.messages }) : null;
  const viaWhatsApp = mode !== 'system';
  const lists = [anyone, ...people.map((p) => p.list)];
  const alone = tasks.filter((t) => !t.assigneeIds.some((id) => id !== viewerId)).length;
  const footer = [
    ...(viaWhatsApp && lists.some((l) => l.stops.length > 1) ? [SS.list.split] : []),
    ...(viaWhatsApp && lists.some((l) => l.shortened) ? [SS.list.shortened] : []),
    ...(viaWhatsApp && lists.some((l) => l.continued) ? [SS.list.continued] : []),
    ...(mode === 'send' && alone > 0
      ? [plural(alone, { one: SS.list.nobodyOne, other: SS.list.nobody })]
      : []),
    ...notes,
  ].join('\n');

  const simple = { id: SIMPLE_LIST, name: SS.list.simple, subtitle: SS.list.simpleHint };
  const choices = [
    simple,
    ...options.map((o) => ({ ...o, subtitle: o.builtin ? STS.builtIn : null })),
  ];
  const pick = (id: string) => {
    setPicked(id);
    onTemplate?.(options.find((o) => o.id === id)?.body ?? null);
  };

  return (
    <View testID={TestIds.share.sheet} style={{ flexShrink: 1 }}>
      <SheetHeader
        title={SS.title}
        description={plural(tasks.length, { one: SS.list.tasksOne, other: SS.list.tasks })}
        onClose={close}
        closeLabel={SS.cancel}
        closeTestID={TestIds.share.cancel}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-4 pb-2">
        <SharePreview
          text={viaWhatsApp ? ((chosen[0]?.list ?? anyone).stops[0]?.text ?? '') : text}
        />
        <ShareTemplateRow
          choices={choices}
          selected={template ?? simple}
          onPick={pick}
          close={close}
          footer={
            hasOthers && body !== null && splitShareTemplate(body).nameInTask
              ? SS.list.nameRepeats
              : null
          }
        />
        {mode === 'send' ? (
          <ListSection header={SS.sendTo}>
            {people.map(({ recipient: r, tasks: theirs, list }) => (
              <ListRow
                key={r.personId}
                testID={TestIds.share.row(r.personId)}
                avatar={<PersonAvatar name={r.name} size="md" dormant={r.dormant} />}
                title={r.name}
                subtitle={[
                  plural(theirs.length, { one: SS.list.tasksOne, other: SS.list.tasks }),
                  !r.phoneE164
                    ? SS.noPhone
                    : [messages(list.stops.length), r.dormant ? SS.dormant : null]
                        .filter(Boolean)
                        .join(' · '),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                selected={ticked.includes(r.personId)}
                selectionRole="checkbox"
                disabled={!r.phoneE164}
                onPress={() => toggle(r.personId)}
              />
            ))}
          </ListSection>
        ) : null}
        <ListSection footer={footer || null} footerTestID={TestIds.share.note}>
          {mode === 'send' ? (
            <ListRow
              testID={TestIds.share.withoutPerson}
              icon={MessageCircle}
              primary
              title={SS.withoutPerson}
              subtitle={[
                plural(tasks.length, { one: SS.list.tasksOne, other: SS.list.tasks }),
                messages(anyone.stops.length),
              ]
                .filter(Boolean)
                .join(' · ')}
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
        <Button
          testID={TestIds.share.send}
          disabled={waiting || installed === null || (mode === 'send' && chosen.length === 0)}
          onPress={onPrimary}
        >
          <Icon as={Send} size="md" className="text-primary-foreground" />
          <Text>{primaryLabel}</Text>
        </Button>
      </SheetFooter>
    </View>
  );
}
