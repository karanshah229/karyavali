import * as WebBrowser from 'expo-web-browser';
import { Columns3, type LucideIcon, UsersRound, WifiOff } from 'lucide-react-native';
import * as React from 'react';
import { Image, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { LINKS } from '@/constants/links';
import { TestIds } from '@/constants/test-ids';
import { useRouter } from '@/hooks/use-router';
import { S } from '@/i18n';

import { isPendingFresh, useOnboardingStore } from '../stores/onboarding';

const ICONS: LucideIcon[] = [Columns3, UsersRound, WifiOff];

const APP_ICON = require('../../../../assets/images/icon.png') as number;

/** O1 Welcome (ux-spec §10). */
export function WelcomeScreen() {
  const router = useRouter();

  // App killed while a code was pending: resume at Enter code (ux-spec F1 variants).
  React.useEffect(() => {
    const { pending } = useOnboardingStore.getState();
    if (isPendingFresh(pending)) {
      router.push('/phone');
      router.push('/code');
    }
  }, [router]);

  return (
    <SafeAreaView
      testID={TestIds.welcome.screen}
      className="flex-1 bg-background"
      edges={['top', 'bottom']}
    >
      <ScrollView
        contentContainerClassName="grow px-4 pb-6 pt-12"
        // Web: nothing inside takes focus, so the text itself must scroll with the keyboard.
        {...(Platform.OS === 'web' ? { tabIndex: 0 } : null)}
      >
        <View className="items-center">
          <Image
            source={APP_ICON}
            // Plain style: on web the asset's own size would win over classes.
            style={{ width: 88, height: 88, borderRadius: 20 }}
            accessibilityIgnoresInvertColors
            accessible={false}
            importantForAccessibility="no"
          />
        </View>
        <Text testID={TestIds.welcome.title} variant="largeTitle" className="mt-6 text-center">
          {S.welcome.title}
        </Text>
        <Text variant="body" className="mt-2 text-center text-muted-foreground">
          {S.welcome.subtitle}
        </Text>
        <View className="mt-10 gap-6">
          {S.welcome.features.map((f, i) => (
            <View key={f.title} className="flex-row gap-4" accessible>
              <Icon as={ICONS[i] ?? Columns3} size="lg" className="mt-0.5 text-primary" />
              <View className="flex-1">
                <Text variant="headline">{f.title}</Text>
                <Text variant="subhead" className="text-muted-foreground">
                  {f.body}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View className="gap-2 px-4 pb-2">
        <Text variant="footnote" className="text-center text-muted-foreground">
          {S.welcome.legalPrefix}
        </Text>
        <View className="flex-row flex-wrap items-center justify-center">
          <Button
            variant="link"
            size="sm"
            className="min-h-12"
            testID={TestIds.welcome.termsLink}
            accessibilityRole="link"
            onPress={() => void WebBrowser.openBrowserAsync(LINKS.terms)}
          >
            <Text variant="footnote">{S.welcome.terms}</Text>
          </Button>
          <Text variant="footnote" className="text-muted-foreground">
            {S.welcome.legalMiddle.trim()}
          </Text>
          <Button
            variant="link"
            size="sm"
            className="min-h-12"
            testID={TestIds.welcome.privacyLink}
            accessibilityRole="link"
            onPress={() => void WebBrowser.openBrowserAsync(LINKS.privacy)}
          >
            <Text variant="footnote">{S.welcome.privacy}</Text>
          </Button>
        </View>
        <Button size="lg" testID={TestIds.welcome.continue} onPress={() => router.push('/phone')}>
          <Text>{S.welcome.continue}</Text>
        </Button>
      </View>
    </SafeAreaView>
  );
}
