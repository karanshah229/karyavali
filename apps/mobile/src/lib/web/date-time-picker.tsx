/**
 * `@react-native-community/datetimepicker` on web, which that package does not support. The app
 * uses its imperative Android API everywhere except iOS, so `open()` is what matters: a native
 * <dialog> (focus trap, Escape, above every sheet) holding the browser's own date or time input.
 */
import { S } from '@/i18n';
import { useThemeStore } from '@/stores/theme';
import { colors, overlay } from '@/theme/tokens';

type OpenOptions = {
  mode: 'date' | 'time';
  value: Date;
  minimumDate?: Date;
  is24Hour?: boolean;
  onValueChange?(event: unknown, picked: Date): void;
  onDismiss?(): void;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const toDateInput = (d: Date) =>
  `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The picked value on top of `base` (the other half of the date is kept); null when empty. */
export function fromInput(mode: 'date' | 'time', text: string, base: Date): Date | null {
  const parts = text.split(/[-:]/).map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null;
  const next = new Date(base);
  if (mode === 'time') next.setHours(parts[0] ?? 0, parts[1] ?? 0, 0, 0);
  else next.setFullYear(parts[0] ?? 1970, (parts[1] ?? 1) - 1, parts[2] ?? 1);
  return next;
}

function isDark(): boolean {
  const preference = useThemeStore.getState().preference;
  if (preference !== 'system') return preference === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function open(options: OpenOptions): void {
  const { mode, value, minimumDate } = options;
  const scheme = isDark() ? 'dark' : 'light';
  const c = colors[scheme];
  const label = mode === 'date' ? S.web.pickDate : S.web.pickTime;

  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', label);
  dialog.style.cssText = `margin:auto;padding:20px;border:1px solid ${c.border};border-radius:16px;background:${c.card};color:${c.foreground};color-scheme:${scheme};font:16px/24px system-ui,sans-serif;min-width:280px;max-width:90vw;box-sizing:border-box`;
  const backdrop = document.createElement('style');
  backdrop.textContent = `dialog::backdrop{background:${overlay[scheme]}}`;

  const form = document.createElement('form');
  form.method = 'dialog';
  const title = document.createElement('label');
  title.textContent = label;
  title.style.cssText = 'display:block;font-weight:600;margin-bottom:12px';
  const input = document.createElement('input');
  input.type = mode;
  input.required = true;
  input.id = 'karyavali-date-time-input';
  title.htmlFor = input.id;
  input.value = mode === 'date' ? toDateInput(value) : toTimeInput(value);
  if (mode === 'date' && minimumDate) input.min = toDateInput(minimumDate);
  input.style.cssText = `display:block;width:100%;min-height:48px;box-sizing:border-box;padding:8px 12px;font:inherit;border:1px solid ${c.input};border-radius:8px;background:${c.background};color:${c.foreground}`;

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:16px';
  const button = (text: string, type: 'button' | 'submit', background: string, color: string) => {
    const b = document.createElement('button');
    b.type = type;
    b.textContent = text;
    b.style.cssText = `min-height:48px;padding:0 16px;font:inherit;font-weight:600;border:0;border-radius:8px;cursor:pointer;background:${background};color:${color}`;
    return b;
  };
  const cancel = button(S.common.cancel, 'button', 'transparent', c.primary);
  const done = button(S.common.done, 'submit', c.primary, c.primaryForeground);
  cancel.addEventListener('click', () => dialog.close());
  actions.append(cancel, done);
  form.append(title, input, actions);
  dialog.append(backdrop, form);

  let picked: Date | null = null;
  form.addEventListener('submit', () => {
    picked = fromInput(mode, input.value, value);
  });
  // A sheet behind the dialog also listens for Escape; it must stay open.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('close', () => {
    dialog.remove();
    previous?.focus();
    if (picked) options.onValueChange?.({ type: 'set' }, picked);
    else options.onDismiss?.();
  });

  const previous = document.activeElement as HTMLElement | null;
  document.body.appendChild(dialog);
  dialog.showModal();
  input.focus();
}

export const DateTimePickerAndroid = { open, dismiss: () => Promise.resolve(false) };

/** The inline picker is iOS only. */
export default function DateTimePicker(): null {
  return null;
}
