import { useFocusEffect, useRouter } from 'expo-router';
import {
  Columns3,
  Languages,
  ListTodo,
  type LucideIcon,
  Search,
  SquarePen,
  UsersRound,
} from 'lucide-react-native';
import * as React from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { LanguageOptions } from '../components/language-options';
import { useIntroStore } from '../stores/intro';
import { OS } from '../strings';

type Card = { key: string; icon: LucideIcon; title: string; body: string; language?: boolean };

/** A card whose title and body are read in the active language at render time. */
function card(
  key: string,
  icon: LucideIcon,
  text: () => { title: string; body: string },
  language?: boolean,
): Card {
  return {
    key,
    icon,
    get title() {
      return text().title;
    },
    get body() {
      return text().body;
    },
    ...(language ? { language } : {}),
  };
}

/** Language first (D16), then the core ideas in the order a new person meets them. */
export const INTRO_CARDS: readonly Card[] = [
  card('language', Languages, () => OS.intro.language, true),
  card('my-tasks', ListTodo, () => OS.intro.cards.myTasks),
  card('projects', Columns3, () => OS.intro.cards.projects),
  card('new-task', SquarePen, () => OS.intro.cards.newTask),
  card('find', Search, () => OS.intro.cards.find),
  card('people', UsersRound, () => OS.intro.cards.people),
];

/**
 * O6 Intro (ux-spec O6, D18): swipe cards after Your profile for a new sign-up, and from
 * Settings → "Replay intro". Native paging scroll; "Skip", "Next" / "Get started"; Back goes to
 * the previous card (on the first card it closes, like Skip).
 */
export function IntroScreen() {
  const router = useRouter();
  const pid = useAuthStore((s) => s.pid);
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [width, setWidth] = React.useState(window.width);
  const [index, setIndex] = React.useState(0);
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const announced = React.useRef(false);
  const total = INTRO_CARDS.length;
  const last = index === total - 1;

  const finish = React.useCallback(() => {
    useIntroStore.getState().finish(pid);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [pid, router]);

  const goTo = React.useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(total - 1, next));
      scrollRef.current?.scrollTo({ x: clamped * width, animated: !reduceMotion });
      setIndex(clamped);
    },
    [reduceMotion, total, width],
  );

  // Screen readers hear each card as it comes into view (not the first: focus lands on it).
  React.useEffect(() => {
    if (!announced.current) {
      announced.current = true;
      return;
    }
    const card = INTRO_CARDS[index];
    if (!card) return;
    AccessibilityInfo.announceForAccessibility(
      fmt(OS.intro.announce, { title: card.title, n: index + 1, total }),
    );
  }, [index, total]);

  useFocusEffect(
    React.useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (index > 0) goTo(index - 1);
        else finish();
        return true;
      });
      return () => sub.remove();
    }, [finish, goTo, index]),
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && w !== width) {
      setWidth(w);
      // Keep the current card in place after a rotation or a window resize.
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ x: index * w, animated: false }));
    }
  };

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== index) setIndex(Math.max(0, Math.min(total - 1, next)));
  };

  return (
    <View
      testID={TestIds.intro.screen}
      className="flex-1 bg-background"
      style={{ paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }}
      onLayout={onLayout}
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumEnd}
        className="flex-1"
      >
        {INTRO_CARDS.map((card, i) => {
          const current = i === index;
          return (
            <View
              key={card.key}
              testID={TestIds.intro.card(i)}
              style={{ width }}
              // Only the card in view is read by screen readers.
              importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}
              accessibilityElementsHidden={!current}
            >
              <ScrollView
                contentContainerClassName="flex-grow justify-center gap-4 px-6 py-8"
                showsVerticalScrollIndicator={false}
              >
                <View
                  className="h-24 w-24 items-center justify-center self-center rounded-full bg-primary/10"
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                >
                  <Icon as={card.icon} size={44} className="text-primary" />
                </View>
                <Text
                  testID={TestIds.intro.title(i)}
                  variant="title1"
                  role="heading"
                  className="text-center"
                >
                  {card.title}
                </Text>
                <Text variant="subhead" className="text-center text-muted-foreground">
                  {card.body}
                </Text>
                {card.language ? (
                  <View className="mt-2">
                    <LanguageOptions />
                  </View>
                ) : null}
              </ScrollView>
            </View>
          );
        })}
      </ScrollView>

      <View className="gap-4 px-6 pt-2">
        <View
          testID={TestIds.intro.dots}
          className="flex-row items-center justify-center gap-2"
          accessible
          accessibilityLabel={fmt(OS.intro.position, { n: index + 1, total })}
        >
          {INTRO_CARDS.map((card, i) => (
            <View
              key={card.key}
              className={cn(
                'h-2 rounded-full',
                i === index ? 'w-6 bg-primary' : 'w-2 bg-muted-foreground/40',
              )}
            />
          ))}
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          {last ? (
            <View />
          ) : (
            <Button
              variant="ghost"
              testID={TestIds.intro.skip}
              accessibilityLabel={OS.intro.skipLabel}
              onPress={finish}
            >
              <Text>{OS.intro.skip}</Text>
            </Button>
          )}
          <Button
            size="lg"
            testID={last ? TestIds.intro.getStarted : TestIds.intro.next}
            className="grow"
            onPress={() => (last ? finish() : goTo(index + 1))}
          >
            <Text>{last ? OS.intro.getStarted : OS.intro.next}</Text>
          </Button>
        </View>
      </View>
    </View>
  );
}
