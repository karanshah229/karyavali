import { UsersRound } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Icon } from '@/components/ui/icon';
import type { PersonInfo } from '@/features/members/hooks/use-person-directory';
import { cn } from '@/lib/utils';

/** Two overlapped avatars of a group (P9 rows), or a people icon when it is empty. */
export function GroupFaces({
  personIds,
  person,
}: {
  personIds: readonly string[];
  person(personId: string): Pick<PersonInfo, 'name' | 'avatarUrl' | 'dormant'>;
}) {
  const faces = personIds.slice(0, 2);
  if (faces.length === 0)
    return (
      <View className="size-10 items-center justify-center rounded-full bg-primary-tint">
        <Icon as={UsersRound} size={20} className="text-primary" />
      </View>
    );
  return (
    <View className="size-10 flex-row items-center">
      {faces.map((id, i) => {
        const info = person(id);
        return (
          <View
            key={id}
            className={cn('rounded-full border-2 border-background', i > 0 && '-ml-5')}
          >
            <PersonAvatar name={info.name} uri={info.avatarUrl} dormant={info.dormant} size="sm" />
          </View>
        );
      })}
    </View>
  );
}
