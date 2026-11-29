import { CloudOff } from 'lucide-react-native';
import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';

type SessionScreenProps = {
  failed: boolean;
  onRetry(): void;
  onSignOut(): void;
};

/** Between sign-in and the shell: "Setting up your account…", or an error with Try again. */
export function SessionScreen({ failed, onRetry, onSignOut }: SessionScreenProps) {
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      {failed ? (
        <View
          testID={TestIds.session.error}
          className="flex-1 items-center justify-center gap-3 px-8"
        >
          <View className="mb-1 h-14 w-14 items-center justify-center rounded-xl bg-primary-tint">
            <Icon as={CloudOff} size={28} className="text-primary" />
          </View>
          <Text variant="title3" className="text-center">
            {S.session.failedTitle}
          </Text>
          <Text variant="muted" className="text-center">
            {S.session.failedBody}
          </Text>
          <Button className="mt-3" testID={TestIds.session.retry} onPress={onRetry}>
            <Text>{S.session.retry}</Text>
          </Button>
          <Button variant="ghost" testID={TestIds.session.signOut} onPress={onSignOut}>
            <Text className="text-destructive">{S.session.signOut}</Text>
          </Button>
        </View>
      ) : (
        <View
          testID={TestIds.session.settingUp}
          className="flex-1 items-center justify-center gap-4 px-8"
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={S.session.settingUp}
        >
          <ActivityIndicator size="large" />
          <Text variant="muted" className="text-center">
            {S.session.settingUp}
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}
