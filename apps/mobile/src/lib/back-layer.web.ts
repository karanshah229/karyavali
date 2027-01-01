import * as React from 'react';

import { useInProgress } from './in-progress';
import { installHistoryLayers } from './web/history-layers';

/** Browser Back closes this layer (or asks, with `guard`) instead of leaving the page. */
export function useBackLayer(
  active: boolean,
  onBack: () => void,
  { guard = false }: { guard?: boolean } = {},
): void {
  useInProgress(active);
  const latest = React.useRef(onBack);
  React.useEffect(() => {
    latest.current = onBack;
  });
  React.useEffect(() => {
    if (!active) return;
    const release = installHistoryLayers().open(() => latest.current());
    if (!guard) return release;
    // Reloading or closing the tab would lose the same work: the browser asks in its own words.
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      release();
    };
  }, [active, guard]);
}

/** See back-layer.ts. `guard: false`: nothing is lost when the tab closes. */
export function useBackHandler(
  active: boolean,
  onBack: () => void,
  { guard = true }: { guard?: boolean } = {},
): void {
  useBackLayer(active, onBack, { guard });
}
