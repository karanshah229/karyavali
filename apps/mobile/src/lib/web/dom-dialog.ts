import { useThemeStore } from '@/stores/theme';
import { colors, overlay, type ColorScheme, type Palette } from '@/theme/tokens';

import { installHistoryLayers } from './history-layers';

/** The theme in use, for browser elements outside React. */
export function currentScheme(): ColorScheme {
  const preference = useThemeStore.getState().preference;
  if (preference !== 'system') return preference;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export type DomDialog = {
  element: HTMLDialogElement;
  colors: Palette;
  button(text: string, kind: 'primary' | 'plain' | 'danger'): HTMLButtonElement;
  /** A row of buttons at the end. */
  actions(...buttons: HTMLButtonElement[]): HTMLDivElement;
  /** Closes it; `onClose` runs once, however it closed. */
  close(): void;
  show(focus?: HTMLElement): void;
};

/**
 * A native <dialog> in the app's look: above every sheet, focus stays inside, Escape and browser
 * Back close only it. For the few dialogs that replace a phone's system dialog.
 */
export function createDomDialog(label: string, onClose: () => void): DomDialog {
  const scheme = currentScheme();
  const c = colors[scheme];
  const element = document.createElement('dialog');
  element.setAttribute('aria-label', label);
  element.style.cssText = `margin:auto;padding:20px;border:1px solid ${c.border};border-radius:16px;background:${c.card};color:${c.foreground};color-scheme:${scheme};font:16px/24px system-ui,sans-serif;min-width:280px;max-width:min(92vw,520px);box-sizing:border-box`;
  const backdrop = document.createElement('style');
  backdrop.textContent = `dialog::backdrop{background:${overlay[scheme]}}`;
  element.append(backdrop);

  const previous = document.activeElement as HTMLElement | null;
  let release: (() => void) | null = null;
  element.addEventListener('close', () => {
    release?.();
    element.remove();
    previous?.focus();
    onClose();
  });

  const styles = {
    primary: [c.primary, c.primaryForeground],
    danger: [c.destructive, c.destructiveForeground],
    plain: ['transparent', c.primary],
  } as const;
  return {
    element,
    colors: c,
    button(text, kind) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = `min-height:48px;padding:0 16px;font:inherit;font-weight:600;border:0;border-radius:8px;cursor:pointer;background:${styles[kind][0]};color:${styles[kind][1]}`;
      return b;
    },
    actions(...buttons) {
      const row = document.createElement('div');
      row.style.cssText =
        'display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:16px';
      row.append(...buttons);
      return row;
    },
    close: () => element.close(),
    show(focus) {
      document.body.appendChild(element);
      element.showModal();
      release = installHistoryLayers().open(() => element.close());
      focus?.focus();
    },
  };
}
