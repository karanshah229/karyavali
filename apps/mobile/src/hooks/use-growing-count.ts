import * as React from 'react';

/** How many items the first render draws: more than fills any screen. */
const FIRST = 15;
/** How many each following step adds. */
const STEP = 40;

/**
 * How many of `total` items to draw now: the first ones at once, the rest in steps right after,
 * which give way to taps. For a list that draws all of its items (KD-92: 300 cards kept the board,
 * and the menu that opened it, waiting for a second). Never goes down again.
 */
export function useGrowingCount(total: number): number {
  const [count, setCount] = React.useState(FIRST);
  React.useEffect(() => {
    if (count < total) React.startTransition(() => setCount((n) => n + STEP));
  }, [count, total]);
  return Math.min(count, total);
}
