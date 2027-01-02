import { Circle, Pause } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetBody, SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { discardCopy } from '@/features/media-edit';
import { plural } from '@/i18n';
import { openSystemSettings } from '@/lib/system-settings';

import { LevelBars } from './level-bars';
import { VoicePlayer } from './voice-player';
import { hasSomething, type Recording } from '../domain/recording';
import { clock, secondsLeft, spokenTime } from '../domain/voice-time';
import { DRAFT_ID, useVoiceRecorder } from '../hooks/use-voice-recorder';
import { VS } from '../strings';

const IDS = TestIds.voice;
const PORTAL = 'voice-recorder';

/**
 * The buttons of the next step stand where those of the last one were: a double tap on "Stop" must
 * not also be "Add".
 */
const DOUBLE_TAP_MS = 600;

type ActionProps = {
  /** What the recorder is doing: the button waits a moment after it has changed. */
  step: string;
  testID: string;
  label: string;
  onPress(): void;
  variant?: 'default' | 'outline';
  destructive?: boolean;
};

/** One of up to three buttons next to each other; at large text they go under each other. */
function Action({ step, testID, label, onPress, variant = 'outline', destructive }: ActionProps) {
  const since = React.useRef(0);
  React.useLayoutEffect(() => {
    since.current = Date.now();
  }, [step]);
  const press = () => {
    if (Date.now() - since.current >= DOUBLE_TAP_MS) onPress();
  };
  return (
    <Button testID={testID} variant={variant} onPress={press} className="grow">
      <Text className={destructive ? 'text-destructive' : undefined}>{label}</Text>
    </Button>
  );
}

/**
 * Records one voice note (KD-87): recording with pause, then listening to it, then "Add". Opens by
 * itself; `onDone` runs once it has closed, with null when nothing was added.
 */
export function VoiceRecorder({ onDone }: { onDone(recording: Recording | null): void }) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const recorder = useVoiceRecorder();
  const { confirm, element } = useConfirm();
  const added = React.useRef<Recording | null>(null);
  const { state, ms } = recorder;
  const { phase } = state;

  React.useEffect(() => sheet.current?.present(), []);

  /** Whatever was recorded is gone after `then`, so it asks. */
  const askFirst = (then: () => void) => {
    if (!hasSomething(state)) {
      then();
      return;
    }
    recorder.pause();
    confirm({
      title: VS.discard.title,
      description: VS.discard.body,
      confirmLabel: VS.discard.confirm,
      cancelLabel: VS.discard.cancel,
      confirmTestID: IDS.discard,
      portalHost: PORTAL,
      onConfirm: then,
    });
  };
  const close = () => sheet.current?.dismiss();
  const askToClose = () => askFirst(close);

  const title =
    phase === 'recording'
      ? VS.recording.title
      : phase === 'paused'
        ? VS.recording.paused
        : phase === 'refused'
          ? VS.refused.title
          : VS.title;
  const left = secondsLeft(ms);

  return (
    <Sheet
      ref={sheet}
      accessibilityLabel={VS.title}
      portalHost={PORTAL}
      guard={hasSomething(state) ? askToClose : undefined}
      onDismiss={() => {
        const recording = added.current;
        if (!recording && state.phase === 'ready') discardCopy(state.recording.uri);
        runAfterSheetsClose(() => onDone(recording));
      }}
    >
      <SheetView style={{ flexShrink: 1 }}>
        <View testID={IDS.sheet} style={{ flexShrink: 1, paddingBottom: insets.bottom + 16 }}>
          <SheetHeader
            title={title}
            titleTestID={IDS.title}
            onClose={askToClose}
            closeTestID={IDS.close}
          />
          <SheetBody contentClassName="gap-4 px-4 pt-2">
            {phase === 'ask' ? (
              <>
                <Text>{VS.ask.body}</Text>
                <Button testID={IDS.allow} onPress={recorder.allow}>
                  <Text>{VS.ask.go}</Text>
                </Button>
              </>
            ) : null}

            {phase === 'refused' ? (
              <>
                <Text>{VS.refused.body}</Text>
                <Button testID={IDS.settings} onPress={() => openSystemSettings()}>
                  <Text>{VS.refused.openSettings}</Text>
                </Button>
              </>
            ) : null}

            {phase === 'checking' || phase === 'starting' || phase === 'saving' ? (
              <Text className="py-8 text-center text-muted-foreground">
                {phase === 'saving' ? VS.recording.saving : VS.recording.starting}
              </Text>
            ) : null}

            {state.phase === 'recording' || state.phase === 'paused' ? (
              <>
                <View className="flex-row items-center justify-center gap-3">
                  {/* A shape and the word in the title, not only red. */}
                  <Icon
                    as={state.phase === 'paused' ? Pause : Circle}
                    size="md"
                    fill="currentColor"
                    className={
                      state.phase === 'paused' ? 'text-muted-foreground' : 'text-destructive'
                    }
                  />
                  <Text
                    testID={IDS.clock}
                    variant="largeTitle"
                    role="timer"
                    accessibilityLabel={spokenTime(ms)}
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {clock(ms)}
                  </Text>
                </View>
                <LevelBars levels={recorder.levels} moving={state.phase === 'recording'} />
                <Text variant="subhead" className="text-center text-muted-foreground">
                  {state.phase === 'paused' && state.interrupted
                    ? VS.recording.interrupted
                    : left === null
                      ? VS.recording.limit
                      : plural(left, VS.recording.left)}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Action
                    step={phase}
                    testID={IDS.delete}
                    label={VS.recording.delete}
                    destructive
                    onPress={askToClose}
                  />
                  {state.phase === 'recording' ? (
                    <Action
                      step={phase}
                      testID={IDS.pause}
                      label={VS.recording.pause}
                      onPress={recorder.pause}
                    />
                  ) : (
                    <Action
                      step={phase}
                      testID={IDS.resume}
                      label={VS.recording.resume}
                      onPress={recorder.resume}
                    />
                  )}
                  <Action
                    step={phase}
                    testID={IDS.stop}
                    label={VS.recording.stop}
                    variant="default"
                    onPress={recorder.stop}
                  />
                </View>
              </>
            ) : null}

            {state.phase === 'ready' ? (
              <>
                <Text className="text-muted-foreground">
                  {recorder.full ? `${VS.ready.full} ${VS.ready.body}` : VS.ready.body}
                </Text>
                <VoicePlayer
                  id={DRAFT_ID}
                  lengthMs={state.recording.durationMs}
                  find={async () => state.recording.uri}
                />
                <View className="flex-row flex-wrap gap-2">
                  <Action
                    step={phase}
                    testID={IDS.delete}
                    label={VS.recording.delete}
                    destructive
                    onPress={askToClose}
                  />
                  <Action
                    step={phase}
                    testID={IDS.again}
                    label={VS.ready.again}
                    onPress={() => askFirst(recorder.again)}
                  />
                  <Action
                    step={phase}
                    testID={IDS.add}
                    label={VS.ready.add}
                    variant="default"
                    onPress={() => {
                      added.current = state.recording;
                      close();
                    }}
                  />
                </View>
              </>
            ) : null}

            {state.phase === 'failed' ? (
              <>
                <Text testID={IDS.failed} accessibilityLiveRegion="polite">
                  {VS.problems[state.problem]}
                </Text>
                <Button testID={IDS.again} onPress={recorder.again}>
                  <Text>{VS.problems.tryAgain}</Text>
                </Button>
              </>
            ) : null}
          </SheetBody>
        </View>
      </SheetView>
      {element}
    </Sheet>
  );
}
