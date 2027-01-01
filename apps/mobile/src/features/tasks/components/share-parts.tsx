import * as Haptics from 'expo-haptics';
import * as React from 'react';
import { AccessibilityInfo, AppState, Linking, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';

import { SHARE_URL_MAX } from '../domain/share-list';
import {
  sequenceCurrent,
  sequenceProgress,
  sequenceReducer,
  startSequence,
  type ShareSequence,
  type ShareSequenceAction,
} from '../domain/whatsapp-message';
import { shareStrings as SS } from '../share-strings';

/** What the two "Share on WhatsApp" sheets have in common: one task (T11) and several (KD-89). */

/** How long "Shared with …" stays before the sheet closes (12.6). */
export const DONE_CLOSE_MS = 1200;
const PREVIEW_LINES = 8;
/** The longest link here (see `SHARE_URL_MAX`). */
export const LINK_MAX = Platform.OS === 'web' ? SHARE_URL_MAX.web : SHARE_URL_MAX.phone;

export type ShareSequenceControl = {
  running: boolean;
  seq: ShareSequence;
  screenReader: boolean;
  /** Opens WhatsApp for the first; the others follow with "Next: …". */
  start(queue: readonly string[]): void;
  openNext(): void;
  skip(): void;
  /** The message went out another way (chat picker, share sheet): `onClose` then says shared. */
  sent(): void;
};

/** One WhatsApp chat after the other: opens them, notices the way back, records once at the end. */
export function useShareSequence({
  urlOf,
  record,
  close,
  registerClose,
  onClose,
}: {
  /** The link for an entry of the queue; null = nothing to open. */
  urlOf(key: string): string | null;
  /** Once, with the entries WhatsApp was opened for (also when the sheet is closed early). */
  record(opened: readonly string[]): void;
  close(): void;
  /** The sheet calls the registered function after it has closed. */
  registerClose(fn: () => void): void;
  onClose?(shared: boolean): void;
}): ShareSequenceControl {
  const [seq, setSeq] = React.useState<ShareSequence>(() => startSequence([]));
  const dispatch = (action: ShareSequenceAction) => setSeq((s) => sequenceReducer(s, action));
  const [running, setRunning] = React.useState(false);
  const [screenReader, setScreenReader] = React.useState(false);
  const logged = React.useRef(false);
  const left = React.useRef(false);
  const sentOtherwise = React.useRef(false);

  React.useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled?.()
      ?.then((on) => setScreenReader(!!on))
      .catch(() => undefined);
  }, []);

  const recordOnce = React.useEffectEvent(() => {
    if (logged.current || seq.opened.length === 0) return;
    logged.current = true;
    record(seq.opened);
  });
  const closed = React.useEffectEvent(() => {
    recordOnce();
    onClose?.(sentOtherwise.current || seq.opened.length > 0);
  });
  React.useEffect(() => registerClose(() => closed()), [registerClose]);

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

  const openFor = (key: string | null) => {
    const url = key === null ? null : urlOf(key);
    if (url === null) return;
    left.current = false;
    Linking.openURL(url).catch(() => dispatch({ type: 'failed' }));
  };

  const done = running && seq.phase === 'done';
  React.useEffect(() => {
    if (!done) return;
    recordOnce();
    if (seq.opened.length === 0) {
      close();
      return;
    }
    void Haptics.notificationAsync?.(Haptics.NotificationFeedbackType?.Success);
    if (screenReader) return;
    const timer = setTimeout(close, DONE_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [done, screenReader, seq.opened.length, close]);

  return {
    running,
    seq,
    screenReader,
    start: (queue) => {
      if (queue.length === 0) return;
      const s = startSequence(queue);
      setSeq(s);
      setRunning(true);
      openFor(sequenceCurrent(s));
    },
    openNext: () => {
      dispatch({ type: 'opened' });
      openFor(sequenceCurrent(seq));
    },
    skip: () => dispatch({ type: 'skip' }),
    sent: () => {
      sentOtherwise.current = true;
    },
  };
}

/** While WhatsApp opens for one after the other: "1 of 2 sent", "Next: Rajesh", "Shared with …". */
export function SequenceView({
  sequence,
  nextLabel,
  doneLabel,
  onDone,
}: {
  sequence: ShareSequenceControl;
  nextLabel(key: string): string;
  doneLabel(opened: readonly string[]): string;
  onDone(): void;
}) {
  const { seq, screenReader } = sequence;
  const bottom = useSafeAreaInsets().bottom;
  if (seq.phase === 'done') {
    return (
      <View
        testID={TestIds.share.done}
        className="items-center gap-4 px-4 pt-4"
        style={{ paddingBottom: bottom + 16 }}
        accessibilityLiveRegion="polite"
      >
        <Text variant="headline" className="text-center">
          {doneLabel(seq.opened)}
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
            {nextLabel(current)}
          </Text>
          <Button testID={TestIds.share.nextOpen} onPress={sequence.openNext}>
            <Text>{SS.openWhatsApp}</Text>
          </Button>
          <Button variant="ghost" testID={TestIds.share.nextSkip} onPress={sequence.skip}>
            <Text className="text-primary">{SS.skip}</Text>
          </Button>
        </>
      ) : null}
    </View>
  );
}

/** The message as WhatsApp shows it: 8 lines, then "Show full message". */
export function SharePreview({ text }: { text: string }) {
  const [expanded, setExpanded] = React.useState(false);
  return (
    <View testID={TestIds.share.preview} className="gap-1 rounded-group bg-card p-4">
      <WhatsAppText text={text} lines={expanded ? undefined : PREVIEW_LINES} />
      {!expanded && text.split('\n').length > PREVIEW_LINES ? (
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
