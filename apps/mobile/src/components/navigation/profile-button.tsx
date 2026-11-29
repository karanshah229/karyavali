import { useRouter } from 'expo-router';
import { UserRound } from 'lucide-react-native';
import * as React from 'react';
import { Pressable } from 'react-native';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAuthStore } from '@/stores/auth';

function initials(name: string | null | undefined): string | null {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return null;
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

/**
 * Avatar button, trailing item of every tab-root header (ux-spec §9.7): 32 pt avatar inside a
 * 48 pt target. Opens Profile and settings.
 */
export function ProfileButton() {
  const router = useRouter();
  const name = useAuthStore((s) => s.user?.displayName);
  const letters = initials(name);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile and settings"
      onPress={() => router.push('/profile')}
      className="h-12 w-12 items-center justify-center rounded-full active:opacity-70"
    >
      <Avatar alt="" className="size-8">
        <AvatarFallback className="bg-primary-tint">
          {letters ? (
            <Text variant="footnote" className="font-semibold text-primary">
              {letters}
            </Text>
          ) : (
            <Icon as={UserRound} size={18} className="text-primary" />
          )}
        </AvatarFallback>
      </Avatar>
    </Pressable>
  );
}
