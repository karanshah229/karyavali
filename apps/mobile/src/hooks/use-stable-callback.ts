import * as React from 'react';

/**
 * The same function on every render, always running the newest `fn`. For handlers given to
 * memoised rows: a handler that changes on each render redraws every row, also when the screen
 * only opened a menu (KD-92). Call it from events only, never while rendering.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R) {
  const newest = React.useRef(fn);
  React.useInsertionEffect(() => {
    newest.current = fn;
  });
  return React.useCallback((...args: A): R => newest.current(...args), []);
}
