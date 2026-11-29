import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Reduce Motion (iOS) / Remove animations (Android). Animations fall back per ux-spec §14.3.
 */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduce(value);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduce;
}
