import type { Gesture } from 'react-native-gesture-handler';

type PanGesture = ReturnType<typeof Gesture.Pan>;

/** How a drag starts: phones and touch screens hold first, so a plain swipe still scrolls. */
export function startDrag(pan: PanGesture, holdMs: number): PanGesture {
  return pan.activateAfterLongPress(holdMs);
}

/** Extra props for a gesture-driven card (web adds right-click and pointer capture). */
export function cardInputProps(_handlers: { onMenu(): void }): object {
  return {};
}
