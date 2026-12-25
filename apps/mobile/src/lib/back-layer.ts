import * as React from 'react';
import { BackHandler } from 'react-native';

import { useInProgress } from './in-progress';

/**
 * Something the Back button should close or ask about before it leaves the screen. Android's modals
 * already handle Back by themselves; browsers need help (back-layer.web.ts). On phones an open layer
 * only counts as something in progress (in-progress.ts).
 */
export function useBackLayer(
  active: boolean,
  _onBack: () => void,
  _options?: { guard?: boolean },
): void {
  useInProgress(active);
}

/**
 * Back while `active` (an unsaved form, a page inside a screen). Phones: the hardware Back button;
 * web: the browser's Back, which also warns before the tab closes.
 */
export function useBackHandler(
  active: boolean,
  onBack: () => void,
  _options?: { guard?: boolean },
): void {
  useInProgress(active);
  const latest = React.useRef(onBack);
  React.useEffect(() => {
    latest.current = onBack;
  });
  React.useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();
      return true;
    });
    return () => sub.remove();
  }, [active]);
}
