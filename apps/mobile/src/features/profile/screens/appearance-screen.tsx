import { Stack } from 'expo-router';
import { Check } from 'lucide-react-native';
import * as React from 'react';
import { ScrollView } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { S } from '@/i18n';
import type { ThemePreference } from '@/stores/theme';

const OPTIONS: { value: ThemePreference; testID: string }[] = [
  { value: 'system', testID: TestIds.appearance.system },
  { value: 'light', testID: TestIds.appearance.light },
  { value: 'dark', testID: TestIds.appearance.dark },
];

/** P5 Appearance (ux-spec §10): System / Light / Dark with a checkmark, applied at once. */
export function AppearanceScreen() {
  const { preference, setPreference } = useColorScheme();
  return (
    <ScrollView
      testID={TestIds.appearance.screen}
      className="flex-1 bg-background"
      contentContainerClassName="p-4"
      accessibilityRole="radiogroup"
    >
      <Stack.Screen options={{ title: S.appearance.title }} />
      <ListSection>
        {OPTIONS.map((o) => (
          <ListRow
            key={o.value}
            testID={o.testID}
            title={S.appearance[o.value]}
            selected={preference === o.value}
            onPress={() => setPreference(o.value)}
            trailing={
              preference === o.value ? <Icon as={Check} size={20} className="text-primary" /> : null
            }
          />
        ))}
      </ListSection>
    </ScrollView>
  );
}
