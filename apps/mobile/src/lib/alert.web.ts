import { S } from '@/i18n';

import { createDomDialog } from './web/dom-dialog';

import type { AlertButton } from 'react-native';

/** The phone's system alert, as a dialog in the app's look. Escape and Back mean Cancel. */
export function systemAlert(title: string, message?: string, buttons: AlertButton[] = []): void {
  const list = buttons.length > 0 ? buttons : [{ text: S.common.done }];
  let chosen = list.find((b) => b.style === 'cancel');
  const dialog = createDomDialog(title, () => chosen?.onPress?.());
  dialog.element.setAttribute('role', 'alertdialog');
  const heading = document.createElement('h2');
  heading.textContent = title;
  heading.style.cssText = 'margin:0;font-size:20px;line-height:28px;font-weight:600';
  dialog.element.append(heading);
  if (message) {
    const body = document.createElement('p');
    body.textContent = message;
    body.style.cssText = `margin:8px 0 0;color:${dialog.colors.mutedForeground}`;
    dialog.element.append(body);
  }
  const controls = list.map((button) => {
    const kind =
      button.style === 'destructive' ? 'danger' : button.style === 'cancel' ? 'plain' : 'primary';
    const control = dialog.button(button.text ?? '', kind);
    control.addEventListener('click', () => {
      chosen = button;
      dialog.close();
    });
    return control;
  });
  dialog.element.append(dialog.actions(...controls));
  dialog.show(controls[0]);
}
