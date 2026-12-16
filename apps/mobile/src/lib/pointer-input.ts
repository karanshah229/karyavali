import type { Gesture } from 'react-native-gesture-handler';

type PanGesture = ReturnType<typeof Gesture.Pan>;

/**
 * How a drag starts: phones and touch screens hold first, so a plain swipe still scrolls.
 *
 * Call it after the gesture is built, never around `Gesture.Pan()`: Reanimated only runs the
 * callbacks on the UI thread when their chain starts at `Gesture.`, and Android drags break without.
 */
export function startDrag(pan: PanGesture, holdMs: number): void {
  pan.activateAfterLongPress(holdMs);
}

/** Extra props for a gesture-driven card (web adds right-click and pointer capture). */
export function cardInputProps(_handlers: { onMenu(): void }): object {
  return {};
}
