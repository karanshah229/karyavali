import type { Translation } from '@/i18n/catalog';

import type { NudgeStrings } from './nudge-strings';

/** German. Missing keys fall back to English. */
export const de: Translation<NudgeStrings> = {
  menu: 'Erinnern',
  menuFor: '{names} ans Erledigen erinnern',
  menuApprove: '{names} an die Freigabe erinnern',
  menuWhatsApp: 'Über WhatsApp: {names} noch nicht bei Karyavali',
  wait: 'Heute erinnert. Du kannst morgen wieder erinnern.',
  sent: '{names} erinnert',
  offer: {
    title: '{names} erinnert',
    body: 'Noch nicht bei Karyavali: {names}. Per WhatsApp erinnern?',
    confirm: 'Über WhatsApp senden',
    cancel: 'Nicht jetzt',
  },
  offline: 'Verbinde dich mit dem Internet, um zu erinnern.',
  already: 'Du hast heute schon erinnert. Du kannst morgen wieder erinnern.',
  failed: 'Erinnern hat nicht geklappt. Versuch es noch mal.',
};
