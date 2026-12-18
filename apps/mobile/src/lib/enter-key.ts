/**
 * What Enter does in a text box on the web (KD-3), as a pure decision so it can be tested. The
 * hook-up is `useSubmitKeys` in ./submit-keys(.web).ts; phones keep their own keyboard behaviour.
 *
 * - Ctrl+Enter (Windows, Linux) or Cmd+Enter (Mac) always does the box's primary action.
 * - Shift+Enter starts a new line, or does nothing in a box that cannot hold one (a title).
 * - Plain Enter does the primary action in single-purpose boxes (`enter: 'submit'`: a comment, a
 *   title, a name) and starts a new line in long-form boxes (`enter: 'newline'`: a description).
 *   Without a mouse (a phone or tablet browser, whose on-screen keyboard has no Shift), plain Enter
 *   keeps the browser's own behaviour, so a new line is always possible there.
 * - Alt+Enter and Enter while an input method is composing (Hindi, Chinese…) are left alone.
 */
export type EnterMode = 'submit' | 'newline';

/** The parts of a keyboard event the decision needs (a DOM `KeyboardEvent` has all of them). */
export type EnterKeyEvent = {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
};

/** `submit`: do the primary action. `block`: swallow the key. `default`: let the browser act. */
export type EnterAction = 'submit' | 'block' | 'default';

/** The key that triggered a submit: plain Enter, or the Ctrl / Cmd + Enter shortcut. */
export type SubmitTrigger = 'enter' | 'shortcut';

export function enterKeyAction(
  event: EnterKeyEvent,
  {
    enter = 'submit',
    newLines = true,
    mouse,
  }: { enter?: EnterMode; newLines?: boolean; mouse: boolean },
): EnterAction {
  // 229: the key went to an input method (IME) that is still composing.
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.altKey)
    return 'default';
  if (event.ctrlKey || event.metaKey) return 'submit';
  if (event.shiftKey) return newLines ? 'default' : 'block';
  return enter === 'submit' && mouse ? 'submit' : 'default';
}
