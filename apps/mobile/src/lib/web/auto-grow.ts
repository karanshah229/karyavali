import * as React from 'react';

/**
 * Multi-line text boxes on the web, as on phones (KD-6): one line tall when short, taller only when
 * the text really wraps (up to the box's max height, then it scrolls). React Native Web renders
 * them as a <textarea> without `rows`, which browsers draw two lines tall, so a one-line title box
 * jumped from one line (read) to two (editing) and pushed everything under it down.
 *
 * A box that passes `rows` or `numberOfLines` keeps that fixed height. Applied to every TextInput by
 * ./interop.web.ts.
 */
export function autoGrows(props: Record<string, unknown>): boolean {
  return props.multiline === true && props.rows == null && props.numberOfLines == null;
}

/** Border-box height for a measured content height (scrollHeight includes the padding). */
export function grownHeight(m: {
  scrollHeight: number;
  boxSizing: string;
  border: number;
  padding: number;
}): number {
  return Math.ceil(
    m.boxSizing === 'border-box' ? m.scrollHeight + m.border : m.scrollHeight - m.padding,
  );
}

/** Copied from the box to the measuring copy: everything that changes where lines wrap. */
const COPIED = [
  'box-sizing',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'font-variant',
  'letter-spacing',
  'line-height',
  'text-transform',
  'text-indent',
  'word-spacing',
  'white-space',
  'word-break',
  'overflow-wrap',
  'tab-size',
  'padding-top',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'border-top-width',
  'border-bottom-width',
  'border-left-width',
  'border-right-width',
  'border-top-style',
  'border-bottom-style',
  'border-left-style',
  'border-right-style',
];

let mirror: HTMLTextAreaElement | null = null;

/**
 * Sets the box's height to fit its text. Measured on a hidden copy, so the box itself never
 * shrinks for a moment (which made a scrolled page jump).
 */
export function fitTextBox(box: HTMLTextAreaElement): void {
  if (!box.isConnected || box.offsetWidth === 0) return;
  if (!mirror) {
    mirror = document.createElement('textarea');
    mirror.setAttribute('aria-hidden', 'true');
    mirror.tabIndex = -1;
    mirror.rows = 1;
    mirror.style.cssText =
      'position:absolute;top:0;left:-10000px;visibility:hidden;pointer-events:none;' +
      'height:0;min-height:0;max-height:none;overflow:hidden;resize:none';
    document.body.appendChild(mirror);
  }
  const style = getComputedStyle(box);
  for (const name of COPIED) mirror.style.setProperty(name, style.getPropertyValue(name));
  mirror.style.width = `${box.offsetWidth}px`;
  mirror.value = box.value || box.placeholder || ' ';
  const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
  const height = `${grownHeight({
    scrollHeight: mirror.scrollHeight,
    boxSizing: style.boxSizing,
    border: px('border-top-width') + px('border-bottom-width'),
    padding: px('padding-top') + px('padding-bottom'),
  })}px`;
  if (box.style.height !== height) box.style.height = height;
}

/** Keeps a text box fitted: after each render (new value), on typing and when its width changes. */
export function useAutoGrow(enabled: boolean): (node: unknown) => void {
  const node = React.useRef<HTMLTextAreaElement | null>(null);
  React.useLayoutEffect(() => {
    if (enabled && node.current) fitTextBox(node.current);
  });
  React.useEffect(() => {
    const box = node.current;
    if (!enabled || !box) return;
    const fit = () => fitTextBox(box);
    let width = box.offsetWidth;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (box.offsetWidth === width) return;
            width = box.offsetWidth;
            fit();
          });
    observer?.observe(box);
    box.addEventListener('input', fit);
    void document.fonts?.ready.then(fit);
    return () => {
      observer?.disconnect();
      box.removeEventListener('input', fit);
      box.style.height = '';
    };
  }, [enabled]);
  return React.useCallback((value: unknown) => {
    node.current = value instanceof HTMLTextAreaElement ? value : null;
  }, []);
}
