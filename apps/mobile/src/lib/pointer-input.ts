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

export type HoldHandlers = {
  /** Holding with a finger: start selecting (KD-48). */
  onSelect(): void;
  /** Right-click, or the keyboard's menu key: the task's menu. */
  onMenu(): void;
};

/** Extra props for a gesture-driven card (web adds right-click and pointer capture). */
export function cardInputProps(_handlers: HoldHandlers): object {
  return {};
}

/** Holding a pressable row: phones select. On web a right-click opens the menu instead. */
export function holdInputProps({ onSelect }: HoldHandlers): {
  onLongPress(): void;
  delayLongPress: number;
} {
  return { onLongPress: onSelect, delayLongPress: 300 };
}

/** Was the last input a finger (not a mouse or a keyboard)? */
export const isTouchInput = (): boolean => true;

/** Shift held during a press (web). */
export const withShift = (_event: unknown): boolean => false;
