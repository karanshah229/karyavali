// eslint-disable-next-line no-restricted-imports -- this hook wraps it
import { useRouter as useExpoRouter, type ImperativeRouter } from 'expo-router';
import { NavigationContext } from 'expo-router/react-navigation';
import * as React from 'react';

/**
 * How long a screen ignores further "open" calls after one, if it is still in front (KD-43): the
 * push is queued and drawn a few frames later, then animates in for about 350 ms, and the screen
 * underneath keeps taking taps meanwhile.
 */
export const OPENING_MS = 1000;

type Flight = { at: number; sameTurn: boolean };
type Screen = { isFocused(): boolean; addListener(event: 'focus', cb: () => void): () => void };

/** Open calls in flight, per screen (its navigation object), or per component outside screens. */
const flights = new WeakMap<object, Flight>();

function blocked(key: object, screen: Screen | undefined): boolean {
  const flight = flights.get(key);
  if (!flight || flight.sameTurn) return false;
  return Date.now() - flight.at < OPENING_MS || (screen ? !screen.isFocused() : false);
}

function start(key: object) {
  const flight: Flight = { at: Date.now(), sameTurn: true };
  flights.set(key, flight);
  // Calls in the same turn are one action (Welcome resumes with /phone then /code).
  void Promise.resolve().then(() => {
    flight.sameTurn = false;
  });
}

/**
 * `useRouter` from expo-router, but `push` and `navigate` open one screen per tap (KD-43). After
 * a screen opens something, further calls from the same screen are ignored until it is in front
 * again (Back), or for `OPENING_MS` if it never left. So a double tap on "+" opens one New task,
 * and Back returns straight to where you were. `replace`, `back` and the rest are unchanged.
 * Use it everywhere instead of expo-router's (lint rule); the global `router` is for code outside
 * screens (push notifications, sheets that close first).
 */
export function useRouter(): ImperativeRouter {
  const router = useExpoRouter();
  const screen = React.use(NavigationContext) as Screen | undefined;
  const [own] = React.useState(() => ({}));

  React.useEffect(() => {
    if (!screen) return undefined;
    return screen.addListener('focus', () => flights.delete(screen));
  }, [screen]);

  return React.useMemo(() => {
    const key = screen ?? own;
    const once =
      <A extends unknown[]>(open: (...args: A) => void) =>
      (...args: A) => {
        if (blocked(key, screen)) return;
        start(key);
        open(...args);
      };
    return { ...router, push: once(router.push), navigate: once(router.navigate) };
  }, [router, screen, own]);
}
