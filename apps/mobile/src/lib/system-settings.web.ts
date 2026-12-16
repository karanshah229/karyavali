import { S } from '@/i18n';

import { systemAlert } from './alert.web';

/** Browsers give pages no way to open their settings, so this says where the switch is. */
export function openSystemSettings(): void {
  systemAlert(S.web.blockedTitle, S.web.blockedBody);
}
