import type { Gesture } from 'react-native-gesture-handler';

type PanGesture = ReturnType<typeof Gesture.Pan>;

const MOUSE_SLOP = 6;

/** True when the main pointer is a mouse or trackpad. */
const hasMouse = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Mouse: drag as soon as it moves. Touch: hold first, as on phones, so a swipe scrolls. */
export function startDrag(pan: PanGesture, holdMs: number): PanGesture {
  return hasMouse() ? pan.minDistance(MOUSE_SLOP) : pan.activateAfterLongPress(holdMs);
}

/**
 * Extra props for a gesture-driven card. It renders as a <button>, so Enter and Space already work;
 * this adds the menu on right-click (or the keyboard's menu key) and lets a drag leave the card.
 */
export function cardInputProps({ onMenu }: { onMenu(): void }): object {
  return {
    tabIndex: 0,
    // gesture-handler does not capture the pointer for role="button", so a drag would stop at the
    // card's edge.
    onPointerDown: (event: PointerEvent) => {
      if (event.button === 0) (event.currentTarget as Element).setPointerCapture(event.pointerId);
    },
    onContextMenu: (event: Event) => {
      event.preventDefault();
      onMenu();
    },
  };
}
