import { AccessibilityInfo } from 'react-native';

import { installFileDrops } from './file-drops';
import { installHistoryLayers } from './history-layers';

const TEXT_BOX =
  'textarea, input:not([type]), input[type=text], input[type=tel], input[type=search]';
const CONTROL = 'button, [role=button], [role=checkbox], [role=radio], [role=switch], [role=tab]';
/** A press that moves further than this is a drag or swipe, not a tap. */
const TAP_SLOP = 10;

/**
 * Phones keep the keyboard (and the text box's focus) when a button is tapped
 * (`keyboardShouldPersistTaps="handled"`). Browsers move the focus on mouse down, which ended
 * editing before a toolbar button or a suggestion could act. A press elsewhere still ends it.
 */
function keepTextFocus(): void {
  document.addEventListener('mousedown', (event) => {
    const target = event.target as Element | null;
    if (!document.activeElement?.matches(TEXT_BOX) || target?.closest(TEXT_BOX)) return;
    if (target?.closest(CONTROL)) event.preventDefault();
  });
}

/** Phones cancel a press once the finger moves; browsers still send a click after a drag. */
function ignoreClicksAfterDrags(): void {
  let start: { x: number; y: number } | null = null;
  let dragged = false;
  window.addEventListener(
    'pointerdown',
    (event) => {
      start = { x: event.clientX, y: event.clientY };
      dragged = false;
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (event) => {
      if (start && event.buttons && !dragged)
        dragged = Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP;
    },
    true,
  );
  window.addEventListener(
    'click',
    (event) => {
      // `detail` is 0 for clicks made with the keyboard or by code.
      if (!dragged || event.detail === 0) return;
      dragged = false;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
}

/**
 * Escape closes one layer. Alerts and browser dialogs close on key down; React Native Web's Modal
 * closes on key up, so the sheet behind would close with the same key press.
 */
function escapeClosesOneLayer(): void {
  let handled = false;
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape')
        handled = !!document.querySelector('dialog[open], [role=alertdialog]');
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (event) => {
      if (event.key !== 'Escape' || !handled) return;
      handled = false;
      event.stopImmediatePropagation();
    },
    true,
  );
}

let region: HTMLElement | null = null;

/** Reads a message out without moving the focus. */
export function announce(message: string): void {
  if (!region) {
    region = document.createElement('div');
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    region.style.cssText =
      'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    document.body.appendChild(region);
  }
  // Emptied first, so the same message twice is read twice.
  region.textContent = '';
  const target = region;
  setTimeout(() => (target.textContent = message), 50);
}

/**
 * React Native Web leaves announcements empty and always reports a screen reader, which kept
 * sheets and the photo viewer's bar from closing by themselves. Browsers cannot tell.
 */
function fixAccessibilityInfo(): void {
  Object.assign(AccessibilityInfo, {
    announceForAccessibility: announce,
    announceForAccessibilityWithOptions: announce,
    isScreenReaderEnabled: () => Promise.resolve(false),
  });
}

export function installBehaviour(): void {
  installHistoryLayers();
  keepTextFocus();
  ignoreClicksAfterDrags();
  escapeClosesOneLayer();
  fixAccessibilityInfo();
  installFileDrops();
}
