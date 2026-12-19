import * as React from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react-native';

/**
 * Tile sizes: `lg` 56 with a 28 icon (empty states, first-time setup, the session screen), `md` 40
 * with a 20 icon (an Inbox system row in place of an avatar).
 */
const TILE = {
  lg: { box: 'size-14', icon: 28 },
  md: { box: 'size-10', icon: 20 },
} as const;

/**
 * The one icon-tile shape (audit P4/P14, F20): a square with the control radius 12, `--primary-tint`
 * fill and the icon in `--primary`. Decorative: the title next to it says what it means, so it is
 * hidden from screen readers.
 */
export function IconTile({
  icon,
  size = 'lg',
  className,
  testID,
}: {
  icon: LucideIcon;
  size?: keyof typeof TILE;
  className?: string;
  testID?: string;
}) {
  const tile = TILE[size];
  return (
    <View
      testID={testID}
      className={cn(
        'items-center justify-center rounded-control bg-primary-tint',
        tile.box,
        className,
      )}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Icon as={icon} size={tile.icon} className="text-primary" />
    </View>
  );
}
