import { useRouter } from 'expo-router';
import { Columns3, type LucideIcon, UsersRound, WifiOff } from 'lucide-react-native';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Columns3,
    title: 'Projects at a glance',
    body: 'See every task by status, in your own columns.',
  },
  {
    icon: UsersRound,
    title: 'Your contacts are your team',
    body: 'Assign tasks to anyone in your phone.',
  },
  { icon: WifiOff, title: 'Works offline', body: 'Everything saves on your phone first.' },
];

/** O1 Welcome (ux-spec §10). The Terms and Privacy Policy links arrive with wave 2. */
export function WelcomeScreen() {
  const router = useRouter();
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScrollView contentContainerClassName="grow px-4 pb-6 pt-16">
        <Text variant="largeTitle" className="text-center">
          Karyavali
        </Text>
        <Text variant="body" className="mt-2 text-center text-muted-foreground">
          Plan tasks and share them with the people in your phone.
        </Text>
        <View className="mt-10 gap-6">
          {FEATURES.map((f) => (
            <View key={f.title} className="flex-row gap-4">
              <Icon as={f.icon} size={28} className="mt-0.5 text-primary" />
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
      <View className="gap-3 px-4 pb-2">
        <Text variant="footnote" className="text-center text-muted-foreground">
          By continuing, you agree to the Terms and the Privacy Policy.
        </Text>
        <Button size="lg" onPress={() => router.push('/phone')}>
          <Text>Continue</Text>
        </Button>
      </View>
    </SafeAreaView>
  );
}
