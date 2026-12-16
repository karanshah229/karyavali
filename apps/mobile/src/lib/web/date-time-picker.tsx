/**
 * `@react-native-community/datetimepicker` on web, which that package does not support. The app
 * uses its imperative Android API everywhere except iOS, so `open()` is what matters: a native
 * <dialog> (focus trap, Escape, above every sheet) holding the browser's own date or time input.
 */
import { S } from '@/i18n';

import { createDomDialog } from './dom-dialog';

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

function open(options: OpenOptions): void {
  const { mode, value, minimumDate } = options;
  const label = mode === 'date' ? S.web.pickDate : S.web.pickTime;
  let picked: Date | null = null;
  const dialog = createDomDialog(label, () => {
    if (picked) options.onValueChange?.({ type: 'set' }, picked);
    else options.onDismiss?.();
  });
  const c = dialog.colors;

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

  const cancel = dialog.button(S.common.cancel, 'plain');
  cancel.addEventListener('click', dialog.close);
  const done = dialog.button(S.common.done, 'primary');
  done.type = 'submit';
  form.addEventListener('submit', () => {
    picked = fromInput(mode, input.value, value);
  });
  form.append(title, input, dialog.actions(cancel, done));
  dialog.element.append(form);
  dialog.show(input);
}

export const DateTimePickerAndroid = { open, dismiss: () => Promise.resolve(false) };

/** The inline picker is iOS only. */
export default function DateTimePicker(): null {
  return null;
}
