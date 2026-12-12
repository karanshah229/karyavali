import * as React from 'react';

type Focusable = { focus(): void };

const listeners = new Set<() => void>();

/**
 * F-6: tapping the Search tab while it is already open focuses the search box. The tab bar
 * (app/(app)/(tabs)/_layout.tsx) calls this from the trigger's `tabPress` listener.
 */
export function requestSearchFocus(): void {
  listeners.forEach((listener) => listener());
}

/** Focuses `ref` whenever requestSearchFocus() is called while the screen is mounted. */
export function useSearchFocusRequest(ref: React.RefObject<Focusable | null>): void {
  React.useEffect(() => {
    const listener = () => ref.current?.focus();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [ref]);
}
