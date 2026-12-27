import type { Translation } from '@/i18n/catalog';

import type { NudgeStrings } from './nudge-strings';

/** Hindi. Missing keys fall back to English. */
export const hi: Translation<NudgeStrings> = {
  menu: 'याद दिलाएँ',
  menuFor: '{names} को इसे पूरा करने की याद दिलाएँ',
  menuApprove: '{names} को मंज़ूरी देने की याद दिलाएँ',
  menuWhatsApp: 'WhatsApp पर: {names} अभी Karyavali पर नहीं',
  wait: 'आज याद दिला दिया। कल फिर याद दिला सकते हैं।',
  sent: '{names} को याद दिलाया',
  offer: {
    title: '{names} को याद दिलाया',
    body: 'अभी Karyavali पर नहीं: {names}। उन्हें WhatsApp पर याद दिलाएँ?',
    confirm: 'WhatsApp पर भेजें',
    cancel: 'अभी नहीं',
  },
  offline: 'याद दिलाने के लिए इंटरनेट से जुड़ें।',
  already: 'आप आज याद दिला चुके हैं। कल फिर याद दिला सकते हैं।',
  failed: 'याद नहीं दिला सके। फिर से कोशिश करें।',
};
