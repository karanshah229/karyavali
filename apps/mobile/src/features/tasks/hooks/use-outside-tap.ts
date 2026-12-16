import * as React from 'react';
import { Keyboard, Platform, type GestureResponderEvent, type View } from 'react-native';

type ViewNode = React.ComponentRef<typeof View>;

/**
 * F-4d ix(b), xii: a field being edited on T3 (notes, checklist item) leaves edit mode when the
 * user taps anywhere outside it, or closes the keyboard (Android Back). React Native only blurs
 * on taps that no control handles, so the screen reports every tap here and the one active
 * "focus region" decides whether the tap was outside its box.
 */
type Region = { ref: React.RefObject<ViewNode | null>; onOutside(): void };

let active: Region | null = null;

/** Movement (px) and time (ms) under which a touch counts as a tap, not a scroll. */
const TAP_SLOP = 10;
const TAP_MS = 600;

/** Calls the active region's `onOutside` when (pageX, pageY) falls outside its box. */
export function reportTap(pageX: number, pageY: number) {
  const region = active;
  const node = region?.ref.current;
  if (!region || !node) return;
  node.measure((_x, _y, width, height, left, top) => {
    if (active !== region) return;
    const inside = pageX >= left && pageX <= left + width && pageY >= top && pageY <= top + height;
    if (!inside) region.onOutside();
  });
}

/**
 * While `enabled`, makes `ref` the active focus region: a tap outside it, or the keyboard
 * closing, calls `onOutside` (normally: blur the field).
 */
export function useFocusRegion(
  enabled: boolean,
  ref: React.RefObject<ViewNode | null>,
  onOutside: () => void,
) {
  const latest = React.useRef(onOutside);
  React.useEffect(() => {
    latest.current = onOutside;
  });
  React.useEffect(() => {
    if (!enabled) return;
    const region: Region = { ref, onOutside: () => latest.current() };
    active = region;
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      if (active === region) region.onOutside();
    });
    return () => {
      sub.remove();
      if (active === region) active = null;
    };
  }, [enabled, ref]);
}

/** Touch handlers for the screen's root view: report taps (not scrolls) to the focus region. */
export function useOutsideTapReporter() {
  const start = React.useRef<{ x: number; y: number; at: number } | null>(null);
  return React.useMemo(() => {
    const begin = (e: GestureResponderEvent) => {
      const { pageX, pageY } = e.nativeEvent;
      start.current = { x: pageX, y: pageY, at: Date.now() };
    };
    const end = (e: GestureResponderEvent) => {
      const s = start.current;
      start.current = null;
      if (!s || !active) return;
      const { pageX, pageY } = e.nativeEvent;
      const moved = Math.abs(pageX - s.x) > TAP_SLOP || Math.abs(pageY - s.y) > TAP_SLOP;
      if (moved || Date.now() - s.at > TAP_MS) return;
      reportTap(s.x, s.y);
    };
    return {
      onTouchStart: begin,
      onTouchEnd: end,
      // Web: a mouse sends no touch events.
      ...(Platform.OS === 'web' ? { onMouseDown: begin, onMouseUp: end } : null),
    };
  }, []);
}
