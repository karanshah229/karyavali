import type { Gesture } from 'react-native-gesture-handler';

type PanGesture = ReturnType<typeof Gesture.Pan>;

const MOUSE_SLOP = 6;

/** True when the main pointer is a mouse or trackpad. */
const hasMouse = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Mouse: drag as soon as it moves. Touch: hold first, as on phones, so a swipe scrolls. */
export function startDrag(pan: PanGesture, holdMs: number): void {
  if (hasMouse()) pan.minDistance(MOUSE_SLOP);
  else pan.activateAfterLongPress(holdMs);
}

type HoldHandlers = {
  /** Holding with a finger: start selecting (KD-48). */
  onSelect(): void;
  /** Right-click, or the keyboard's menu key: the task's menu. */
  onMenu(): void;
};

// What caused the current event: a laptop can have both a mouse and a touch screen.
let lastInput = 'mouse';
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => (lastInput = e.pointerType), true);
  window.addEventListener('keydown', () => (lastInput = 'keyboard'), true);
}

/** Was the last input a finger (not a mouse or a keyboard)? */
export const isTouchInput = (): boolean => lastInput === 'touch' || lastInput === 'pen';

/** Shift held during a press. */
export const withShift = (event: unknown): boolean => {
  const e = event as { shiftKey?: boolean; nativeEvent?: { shiftKey?: boolean } } | undefined;
  return !!(e?.shiftKey ?? e?.nativeEvent?.shiftKey);
};

/**
 * Holding a pressable row. Browsers report a held finger as a right-click too, so both events look
 * at what caused them: a finger selects; a mouse or the menu key opens the menu.
 */
export function holdInputProps({ onSelect, onMenu }: HoldHandlers): object {
  const held = () => (isTouchInput() ? onSelect() : onMenu());
  return {
    onLongPress: held,
    delayLongPress: 300,
    onContextMenu: (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      held();
    },
  };
}

/**
 * Extra props for a gesture-driven card. It renders as a <button>, so Enter and Space already work;
 * this adds the menu on right-click (or the keyboard's menu key) and lets a drag leave the card.
 */
export function cardInputProps({ onSelect, onMenu }: HoldHandlers): object {
  return {
    tabIndex: 0,
    // gesture-handler does not capture the pointer for role="button", so a drag would stop at the
    // card's edge.
    onPointerDown: (event: PointerEvent) => {
      if (event.button === 0) (event.currentTarget as Element).setPointerCapture(event.pointerId);
    },
    onContextMenu: (event: Event) => {
      event.preventDefault();
      if (!isTouchInput()) onMenu();
      // A finger: the drag gesture selects when the card is let go. With a mouse as the main
      // pointer that gesture doesn't wait for a hold, so select here.
      else if (hasMouse()) onSelect();
    },
  };
}
