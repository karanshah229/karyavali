import * as React from 'react';
import { View } from 'react-native';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { cn } from '@/lib/utils';

/**
 * Loading placeholder (`--skeleton`). Hidden from screen readers; the screen announces loading
 * once instead. The pulse stops when Reduce Motion / Remove animations is on (ux-spec §9.6).
 */
function Skeleton({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  const reduceMotion = useReduceMotion();
  return (
    <View
      className={cn('rounded-md bg-skeleton', !reduceMotion && 'animate-pulse', className)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...props}
    />
  );
}

export { Skeleton };
