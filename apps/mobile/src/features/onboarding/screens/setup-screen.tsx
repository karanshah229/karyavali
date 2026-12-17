import {
  BellRing,
  Inbox,
  Languages,
  type LucideIcon,
  MonitorSmartphone,
  Settings,
  ShieldCheck,
  UsersRound,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { requestPermission } from '@/features/contacts/data/contacts-service';
import { askPermission } from '@/features/notifications/data/push';
import { snoozePriming } from '@/features/notifications/priming';
import { NS } from '@/features/notifications/strings';
import { S } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { LanguageOptions } from '../components/language-options';
import { useSetupStore } from '../stores/setup';
import { OS } from '../strings';

import type { SetupStep } from '../domain/setup';

type Slide = {
  icon: LucideIcon;
  pointIcons: readonly LucideIcon[];
  /** Read at render time, in the active language. */
  text(): { title: string; body: string; points?: readonly string[] };
};

const SLIDES: Record<SetupStep, Slide> = {
  language: { icon: Languages, pointIcons: [], text: () => OS.setup.language },
  contacts: {
    icon: UsersRound,
    pointIcons: [ShieldCheck, MonitorSmartphone],
    text: () => OS.setup.contacts,
  },
  notifications: {
    icon: BellRing,
    pointIcons: [Settings, Inbox],
    text: () => OS.setup.notifications,
  },
};

/** One readable column in wide windows, like the sign-in screens. Labels take the button's width
 * (flex-1) so long ones wrap at 200 %. */
const COLUMN = 'w-full max-w-[440px] self-center';

/**
 * O6 First-time setup (ux-spec O6, KD-1): one slide at a time, shown instead of the app until each is
 * answered. A permission slide says why first; the system prompt opens only from its main button.
 * "Not now" and a refusal both move on.
 */
export function SetupScreen({ step }: { step: SetupStep }) {
  const first = React.useRef(true);

  // Screen readers hear each new slide (not the first: focus lands on it).
  React.useEffect(() => {
    if (first.current) first.current = false;
    else AccessibilityInfo.announceForAccessibility(SLIDES[step].text().title);
  }, [step]);

  return (
    <SafeAreaView
      testID={TestIds.setup.screen}
      className="flex-1 bg-background"
      edges={['top', 'bottom']}
    >
      <SetupSlide key={step} step={step} />
    </SafeAreaView>
  );
}

function SetupSlide({ step }: { step: SetupStep }) {
  const pid = useAuthStore((s) => s.pid);
  const [asking, setAsking] = React.useState(false);
  const slide = SLIDES[step];
  const { title, body, points = [] } = slide.text();

  const next = () => {
    // The card that offers notifications later must not follow this slide at once.
    if (step === 'notifications') snoozePriming();
    if (pid) useSetupStore.getState().answer(step, pid);
  };

  const ask = async (request: () => Promise<unknown>) => {
    if (asking) return;
    setAsking(true);
    // Allowed, refused or failed: the app opens either way.
    await request().catch(() => undefined);
    next();
  };

  return (
    <>
      <ScrollView
        testID={TestIds.setup.slide(step)}
        className="flex-1"
        contentContainerClassName="grow justify-center px-6 py-8"
        // Web: the text itself must scroll with the keyboard.
        {...(Platform.OS === 'web' ? { tabIndex: 0 } : null)}
      >
        <View className={`${COLUMN} gap-4`}>
          <View
            className="h-16 w-16 items-center justify-center self-center rounded-full bg-primary/10"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Icon as={slide.icon} size={32} className="text-primary" />
          </View>
          {/* Padding inside the text box: at 200 % the Hindi marks above the first line are taller than
              the line and Android cuts off what is outside the box. */}
          <Text
            testID={TestIds.setup.title}
            variant="title1"
            role="heading"
            className="-mt-2 pt-2 text-center"
          >
            {title}
          </Text>
          <Text variant="subhead" className="text-center text-muted-foreground">
            {body}
          </Text>
          {step === 'language' ? (
            <View className="mt-2">
              <LanguageOptions />
            </View>
          ) : (
            <View className="mt-2 gap-4">
              {points.map((point, i) => (
                <View key={point} className="flex-row gap-3" accessible>
                  <Icon
                    as={slide.pointIcons[i] ?? slide.icon}
                    size={22}
                    className="mt-0.5 text-primary"
                  />
                  <Text variant="subhead" className="flex-1">
                    {point}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <View className="px-6 pb-3 pt-2">
        <View className={`${COLUMN} gap-2`}>
          {step === 'language' ? (
            <Button size="lg" testID={TestIds.setup.next} onPress={next}>
              <Text className="flex-1">{OS.setup.next}</Text>
            </Button>
          ) : (
            <>
              <Button
                size="lg"
                testID={TestIds.setup.allow}
                disabled={asking}
                accessibilityState={{ disabled: asking, busy: asking }}
                onPress={() => void ask(step === 'contacts' ? requestPermission : askPermission)}
              >
                <Text className="flex-1">
                  {step === 'contacts' ? S.people.allow : NS.priming.turnOn}
                </Text>
              </Button>
              {/* Stays usable while the prompt is open: browsers may hide theirs. */}
              <Button variant="ghost" testID={TestIds.setup.notNow} onPress={next}>
                <Text className="flex-1">{NS.priming.notNow}</Text>
              </Button>
            </>
          )}
        </View>
      </View>
    </>
  );
}
