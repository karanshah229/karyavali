import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { PersonAvatar } from '@/components/person-avatar';
import { Text } from '@/components/ui/text';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { facepile } from '../domain/members';
import { usePersonDirectory } from '../hooks/use-person-directory';
import { MS } from '../strings';

type FacepileProps = {
  personIds: readonly string[];
  /** Tap target (J3 → J12). Without it the pile is decorative. */
  onPress?: () => void;
  testID?: string;
  className?: string;
};

/** Up to 3 overlapping avatars + "+n" (ux-spec 12.15, J1 / J3). Label "Members, 4 people". */
export function Facepile({ personIds, onPress, testID, className }: FacepileProps) {
  const directory = usePersonDirectory(personIds);
  const { fontScale } = useWindowDimensions();
  // 200 % text: max 2 faces + "+n" (ux-spec §17 layout at 200 %).
  const { shown, more } = facepile(personIds, fontScale >= 2 ? 2 : 3);
  const label = fmt(MS.facepile.label, { n: personIds.length });
  const content = (
    <>
      {shown.map((id, i) => {
        const info = directory.get(id);
        return (
          <View
            key={id}
            className={cn('rounded-full border-2 border-background', i > 0 && '-ml-2')}
          >
            <PersonAvatar name={info.name} uri={info.avatarUrl} dormant={info.dormant} size="sm" />
          </View>
        );
      })}
      {more > 0 ? (
        <Text variant="footnote" className="ml-1 text-muted-foreground">
          {fmt(MS.facepile.more, { n: more })}
        </Text>
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View
        testID={testID}
        className={cn('flex-row items-center', className)}
        accessible
        accessibilityLabel={label}
      >
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={label}
      className={cn('min-h-12 flex-row items-center px-1', className)}
    >
      {content}
    </Pressable>
  );
}
