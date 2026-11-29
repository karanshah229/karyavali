import { UserRound } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/** Up to two initials from a name; null when there is nothing usable. */
export function initialsOf(name: string | null | undefined): string | null {
  const parts = (name ?? '')
    .trim()
    .split(/\s+/)
    .filter((p) => /\p{L}|\p{N}/u.test(p));
  if (parts.length === 0) return null;
  return parts
    .slice(0, 2)
    .map((p) => (p.match(/\p{L}|\p{N}/u)?.[0] ?? '').toUpperCase())
    .join('');
}

const SIZES = {
  sm: { box: 'size-8', text: 'footnote', icon: 16 },
  md: { box: 'size-10', text: 'subhead', icon: 20 },
  lg: { box: 'size-16', text: 'title3', icon: 30 },
  xl: { box: 'size-24', text: 'title1', icon: 44 },
} as const;

type PersonAvatarProps = {
  name?: string | null;
  uri?: string | null;
  size?: keyof typeof SIZES;
  /** "Not on Karyavali yet": muted fill with a dashed ring (ux-spec §9.4). */
  dormant?: boolean;
  className?: string;
};

/** Photo, else initials, else a person glyph. Decorative: the row carries the label. */
export function PersonAvatar({ name, uri, size = 'md', dormant, className }: PersonAvatarProps) {
  const s = SIZES[size];
  const letters = initialsOf(name);
  return (
    <View
      className={cn(
        'rounded-full',
        dormant && 'border-[1.5px] border-dashed border-muted-foreground p-px',
        className,
      )}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Avatar alt="" className={s.box}>
        {uri ? <AvatarImage source={{ uri }} /> : null}
        <AvatarFallback className={dormant ? 'bg-muted' : 'bg-primary-tint'}>
          {letters ? (
            <Text
              variant={s.text}
              // Initials must stay inside the circle at 200 % font size; they are decorative
              // (the row or button carries the name).
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
              className={cn('font-semibold', dormant ? 'text-muted-foreground' : 'text-primary')}
            >
              {letters}
            </Text>
          ) : (
            <Icon as={UserRound} size={s.icon} className="text-primary" />
          )}
        </AvatarFallback>
      </Avatar>
    </View>
  );
}
