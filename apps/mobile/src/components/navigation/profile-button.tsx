import { useRouter } from 'expo-router';
import * as React from 'react';
import { Pressable } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { TestIds } from '@/constants/test-ids';
import { useOwnAvatar } from '@/features/profile/hooks/use-own-avatar';
import { S } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

/**
 * Avatar button, trailing item of every tab-root header (ux-spec §9.7): 32 pt avatar inside a
 * 48 pt target. Opens Profile and settings.
 */
export function ProfileButton() {
  const router = useRouter();
  const name = useAuthStore((s) => s.profile?.displayName);
  const avatar = useOwnAvatar();
  return (
    <Pressable
      testID={TestIds.header.profileButton}
      accessibilityRole="button"
      accessibilityLabel={S.shell.profileButton}
      onPress={() => router.push('/profile')}
      className="h-12 w-12 items-center justify-center rounded-full active:opacity-70"
    >
      <PersonAvatar name={name} uri={avatar} size="sm" />
    </Pressable>
  );
}
