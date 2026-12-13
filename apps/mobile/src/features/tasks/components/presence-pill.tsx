import * as React from 'react';
import { Animated, Pressable, useWindowDimensions, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { m3Strings as M } from '../m3-strings';
import { OptionMenu, type MenuHandle } from './option-menu';

export type PresencePerson = { name: string; avatarUrl: string | null; dormant?: boolean };

/** "Amit is here" / "Amit and Priya are here" / "3 people are here" (and the spoken form). */
export function presenceText(names: readonly string[]): { text: string; label: string } {
  const [a = '', b = ''] = names;
  if (names.length === 1)
    return { text: fmt(M.presence.one, { name: a }), label: fmt(M.presence.oneLabel, { name: a }) };
  if (names.length === 2)
    return { text: fmt(M.presence.two, { a, b }), label: fmt(M.presence.twoLabel, { a, b }) };
  return {
    text: fmt(M.presence.many, { n: names.length }),
    label: fmt(M.presence.manyLabel, { n: names.length }),
  };
}

/**
 * T3 nav bar presence pill (ux-spec 12A.16): facepile (max 3, then "+n") and "Amit is here". At
 * large text or on narrow screens only the avatars show. Tap opens "Here now". Nothing when no one
 * else is here; fades in and out (instant with Reduce Motion). Arrivals are never announced.
 */
export function PresencePill({
  people,
  person,
}: {
  people: readonly string[];
  person(personId: string): PresencePerson;
}) {
  const menu = React.useRef<MenuHandle>(null);
  const reduceMotion = useReduceMotion();
  const { width, fontScale } = useWindowDimensions();
  const [opacity] = React.useState(() => new Animated.Value(0));
  // Keep the last people on screen while fading out (state adjusted during render, not in an effect).
  const [shown, setShown] = React.useState<readonly string[]>(people);
  if (people.length > 0 && people !== shown) setShown(people);

  React.useEffect(() => {
    if (people.length > 0) {
      if (reduceMotion) opacity.setValue(1);
      else Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(opacity, {
      toValue: 0,
      duration: reduceMotion ? 0 : 200,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setShown([]);
    });
  }, [people, reduceMotion, opacity]);

  if (shown.length === 0) return null;
  const names = shown.map((id) => person(id).name);
  const { text, label } = presenceText(names);
  const faces = shown.slice(0, 3);
  const more = shown.length - faces.length;
  const compact = fontScale >= 1.35 || width < 360;

  return (
    <Animated.View style={{ opacity }}>
      <Pressable
        testID={TestIds.presence.pill}
        onPress={() => menu.current?.present()}
        role="button"
        accessibilityLabel={label}
        className="min-h-12 flex-row items-center gap-1.5 rounded-full px-2"
      >
        <View className="flex-row items-center">
          {faces.map((id, i) => {
            const info = person(id);
            return (
              <View
                key={id}
                className={cn('rounded-full border-2 border-background', i > 0 && '-ml-2')}
              >
                <PersonAvatar
                  name={info.name}
                  uri={info.avatarUrl}
                  dormant={info.dormant}
                  size="sm"
                />
              </View>
            );
          })}
          {more > 0 ? (
            <Text variant="footnote" className="ml-1 text-muted-foreground">
              {`+${more}`}
            </Text>
          ) : null}
        </View>
        {compact ? null : (
          <Text variant="footnote" numberOfLines={1} className="shrink text-muted-foreground">
            {text}
          </Text>
        )}
      </Pressable>
      <OptionMenu
        ref={menu}
        title={M.presence.hereNow}
        testID={TestIds.presence.menu}
        sections={[
          {
            options: shown.map((id) => ({
              key: id,
              label: person(id).name,
              testID: TestIds.presence.person(id),
            })),
          },
        ]}
        onSelect={() => undefined}
      />
    </Animated.View>
  );
}
