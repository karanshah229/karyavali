import * as React from 'react';
import { View } from 'react-native';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { cn } from '@/lib/utils';

/** The pulse stops after this long (static placeholder): nothing loops forever (ux-spec §14.3). */
export const SKELETON_PULSE_MS = 3000;

/**
 * Loading placeholder (`--skeleton`). Hidden from screen readers; the screen announces loading
 * once instead. Pulses for the first 3 s only, and not at all when Reduce Motion / Remove
 * animations is on (ux-spec §9.6). An endless pulse also keeps UI-test "settle" waits busy.
 */
function Skeleton({
  className,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  const reduceMotion = useReduceMotion();
  const [pulsing, setPulsing] = React.useState(true);
  React.useEffect(() => {
    const timer = setTimeout(() => setPulsing(false), SKELETON_PULSE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View
      className={cn(
        'rounded-control bg-skeleton',
        !reduceMotion && pulsing && 'animate-pulse',
        className,
      )}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...props}
    />
  );
}

export { Skeleton };
