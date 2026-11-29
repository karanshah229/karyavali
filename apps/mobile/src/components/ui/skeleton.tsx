import * as React from 'react';
import { View } from 'react-native';

import { cn } from '@/lib/utils';

/**
 * Loading placeholder (`--skeleton`). Hidden from screen readers; the screen announces loading
 * once instead. TODO(wave 2): stop the pulse when Reduce Motion is on (ux-spec §9.6).
 */
function Skeleton({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  return (
    <View
      className={cn('animate-pulse rounded-md bg-skeleton', className)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...props}
    />
  );
}

export { Skeleton };
