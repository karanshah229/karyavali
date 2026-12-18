import type { EnterMode, SubmitTrigger } from './enter-key';

export type { EnterMode, SubmitTrigger } from './enter-key';

export type SubmitKeysOptions = {
  /**
   * The box's primary action (send, create, save, done). Leave it out for a box that saves itself
   * when editing ends: the keys then end editing (the box loses focus).
   */
  onSubmit?(trigger: SubmitTrigger): void;
  /** Plain Enter: `'submit'` (default) in single-purpose boxes, `'newline'` in long-form ones. */
  enter?: EnterMode;
  /** False for a box that cannot hold new lines (a title): Shift+Enter does nothing. */
  newLines?: boolean;
};

export type ShortcutHintKind = 'submit' | 'send';

const NONE = {};

/**
 * Text box keys on a desktop browser (KD-3): Shift+Enter new line, Ctrl/Cmd+Enter primary action.
 * Spread the result on a `TextInput` or `Input`:
 *
 *   const keys = useSubmitKeys({ onSubmit: save });
 *   <Input {...keys} />
 *
 * Phones keep their keyboard's behaviour, so here it adds nothing. See ./enter-key.ts.
 */
export function useSubmitKeys(_options: SubmitKeysOptions = {}): object {
  return NONE;
}

/**
 * Tells people about the shortcut on the button it presses (desktop browsers only: a tooltip and
 * `aria-keyshortcuts`). `send` is for a box where plain Enter sends (comments).
 */
export function shortcutHint(_kind: ShortcutHintKind = 'submit'): object {
  return NONE;
}
