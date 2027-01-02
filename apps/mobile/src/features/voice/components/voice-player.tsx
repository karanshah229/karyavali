import { Pause, Play } from 'lucide-react-native';
import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useIsOnline } from '@/hooks/use-network';
import { fmt } from '@/i18n';

import { PositionBar } from './position-bar';
import { seekPlayback, togglePlayback, usePlayback, type FindSound } from '../data/playback';
import { lengthClock, clock, spokenTime } from '../domain/voice-time';
import { VS } from '../strings';

type Props = {
  id: string;
  lengthMs: number;
  find: FindSound;
  /** What it is called, over the bar. */
  title?: string;
  /** Under it: how the upload is going. */
  note?: string | null;
  /** After the times ("⋯"). */
  trailing?: React.ReactNode;
  testID?: string;
};

/** Play and pause, where it is, and how long it is: the same in the recorder, a task and a comment. */
export function VoicePlayer({ id, lengthMs, find, title, note, trailing, testID }: Props) {
  const { colors } = useColorScheme();
  const online = useIsOnline();
  const mine = usePlayback((s) => (s.id === id ? s : null));
  const playing = !!mine?.playing;
  const ms = Math.min(lengthMs, mine?.ms ?? 0);
  const toggle = () => togglePlayback(id, find);

  const problem = mine?.problem
    ? VS.play[mine.problem === 'failed' && !online ? 'offline' : mine.problem]
    : null;
  const action = mine?.loading ? VS.play.loading : playing ? VS.play.pause : VS.play.play;
  const what = title ?? VS.title;

  return (
    <View testID={testID} className="flex-row items-center gap-3 self-stretch">
      <Pressable
        testID={TestIds.voice.play(id)}
        onPress={toggle}
        className="h-12 w-12 items-center justify-center rounded-full bg-primary active:opacity-90"
        role="button"
        accessibilityLabel={`${action}, ${what}, ${spokenTime(lengthMs)}`}
      >
        {mine?.loading ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Icon as={playing ? Pause : Play} size="lg" className="text-primary-foreground" />
        )}
      </Pressable>
      <View className="flex-1">
        {title ? <Text variant="subhead">{title}</Text> : null}
        <PositionBar
          testID={TestIds.voice.position(id)}
          ms={ms}
          lengthMs={lengthMs}
          onSeek={(to) => seekPlayback(id, to)}
          onToggle={toggle}
        />
        <Text
          testID={TestIds.voice.time(id)}
          variant="footnote"
          className="text-muted-foreground"
          style={{ fontVariant: ['tabular-nums'] }}
          // The bar says the same.
          aria-hidden
          importantForAccessibility="no"
        >
          {fmt(VS.time.of, { at: clock(ms), length: lengthClock(lengthMs) })}
        </Text>
        {note ? (
          <Text variant="footnote" className="text-muted-foreground">
            {note}
          </Text>
        ) : null}
        {problem ? (
          <Text
            testID={TestIds.voice.problem(id)}
            variant="footnote"
            className="text-destructive"
            accessibilityLiveRegion="polite"
          >
            {problem}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}
