import { UserRound } from 'lucide-react-native';
import * as React from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { useAuthStore } from '@/stores/auth';

const NAME_MAX = 40;

/**
 * O5 Your profile (ux-spec §10): name (required) and photo (optional) on one screen, no Back.
 * Placeholder: wave 2 adds the photo picker and saves the person document.
 */
export function CreateProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const [name, setName] = React.useState('');
  const trimmed = name.trim();
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View className="flex-1 gap-3 px-4 pt-16">
        <Text variant="title1">Your profile</Text>
        <Text variant="subhead" className="text-muted-foreground">
          Your name and photo are shown to people you work with.
        </Text>
        <View className="mt-6 items-center">
          <Avatar alt="" className="size-24">
            <AvatarFallback>
              <Icon as={UserRound} size={40} className="text-muted-foreground" />
            </AvatarFallback>
          </Avatar>
        </View>
        <View className="mt-6 gap-2">
          <Label nativeID="profile-name">Name</Label>
          <Input
            value={name}
            onChangeText={setName}
            accessibilityLabelledBy="profile-name"
            accessibilityLabel="Name"
            textContentType="name"
            autoCapitalize="words"
            maxLength={NAME_MAX}
            autoFocus
          />
        </View>
      </View>
      <View className="px-4 pb-6">
        <Button
          size="lg"
          disabled={trimmed.length === 0}
          onPress={() =>
            setSession('ready', {
              uid: user?.uid ?? 'stub',
              phoneNumber: user?.phoneNumber ?? null,
              displayName: trimmed,
            })
          }
        >
          <Text>Done</Text>
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
