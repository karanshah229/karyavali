import { fmt, S } from '@/i18n';

import { enterKeyAction } from './enter-key';

import type { ShortcutHintKind, SubmitKeysOptions } from './submit-keys';

export type { EnterMode, SubmitTrigger } from './enter-key';
export type { ShortcutHintKind, SubmitKeysOptions } from './submit-keys';

/** React Native Web hands `onKeyPress` the browser's key down event (React's wrapper). */
type KeyDown = {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  nativeEvent: { isComposing?: boolean; keyCode?: number };
  target: unknown;
  preventDefault(): void;
};

/** A mouse or trackpad is the main pointer: a desktop, so a physical keyboard is likely. */
const hasMouse = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export const isMac = () =>
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad/i.test(
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ||
      navigator.platform ||
      '',
  );

/**
 * Text box keys on a desktop browser (KD-3): Shift+Enter new line, Ctrl/Cmd+Enter primary action,
 * plain Enter as `enter` says. Runs before React Native Web's own Enter handling, which it skips
 * when it acts (`preventDefault`), so `onSubmitEditing` never runs twice. See ./enter-key.ts.
 */
export function useSubmitKeys({ onSubmit, enter, newLines }: SubmitKeysOptions = {}): object {
  return {
    onKeyPress(event: KeyDown) {
      const action = enterKeyAction(
        {
          key: event.key,
          shiftKey: event.shiftKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          isComposing: event.nativeEvent?.isComposing,
          keyCode: event.nativeEvent?.keyCode,
        },
        { enter, newLines, mouse: hasMouse() },
      );
      if (action === 'default') return;
      event.preventDefault();
      if (action === 'block') return;
      const trigger = event.ctrlKey || event.metaKey ? 'shortcut' : 'enter';
      if (onSubmit) onSubmit(trigger);
      else (event.target as { blur?: () => void } | null)?.blur?.();
    },
  };
}

/** "Ctrl+Enter", "⌘+Enter", "Strg+Enter"… */
export function shortcutLabel(kind: ShortcutHintKind = 'submit'): string {
  const keys = {
    mod: isMac() ? '⌘' : S.web.keyCtrl,
    enter: S.web.keyEnter,
    shift: S.web.keyShift,
  };
  return fmt(kind === 'send' ? S.web.shortcutSend : S.web.shortcutSubmit, keys);
}

/**
 * The shortcut on the button it presses: `aria-keyshortcuts` for screen readers, and a tooltip
 * (web.css, `data-shortcut`) shown on hover and keyboard focus where there is a mouse.
 */
export function shortcutHint(kind: ShortcutHintKind = 'submit'): object {
  const mod = isMac() ? 'Meta+Enter' : 'Control+Enter';
  return {
    'aria-keyshortcuts': kind === 'send' ? `Enter ${mod}` : mod,
    // The comment box's button sits at the bottom of the screen: its tooltip goes above it.
    dataSet:
      kind === 'send'
        ? { shortcut: shortcutLabel(kind), shortcutAbove: 'true' }
        : { shortcut: shortcutLabel(kind) },
  };
}
