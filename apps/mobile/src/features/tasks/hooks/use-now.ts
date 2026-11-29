import * as React from 'react';

/**
 * Current time for relative dates ("Today", "5 min ago"), refreshed every `intervalMs` so labels
 * roll over without reading the clock during render.
 */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
