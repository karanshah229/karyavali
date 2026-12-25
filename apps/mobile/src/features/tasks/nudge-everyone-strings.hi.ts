import type { Translation } from '@/i18n/catalog';

import type { NudgeEveryoneStrings } from './nudge-everyone-strings';

/** Hindi. Missing keys fall back to English. */
export const hi: Translation<NudgeEveryoneStrings> = {
  menu: 'सबको याद दिलाएँ',
  menuFor: {
    one: '{n} व्यक्ति को उनके खुले कामों की याद दिलाएँ',
    other: '{n} लोगों को उनके खुले कामों की याद दिलाएँ',
  },
  menuWhatsApp: {
    one: 'WhatsApp पर: {n} व्यक्ति अभी Karyavali पर नहीं',
    other: 'WhatsApp पर: {n} लोग अभी Karyavali पर नहीं',
  },
  nothing: 'याद दिलाने के लिए कोई खुला काम नहीं',
  wait: 'आज सबको याद दिला दिया। कल फिर याद दिला सकते हैं।',
  confirm: {
    title: '{people} को {tasks} की याद दिलाएँ?',
    people: { one: '{n} व्यक्ति', other: '{n} लोगों' },
    tasks: { one: '{n} खुले काम', other: '{n} खुले कामों' },
    body: 'हर व्यक्ति को उसके सभी कामों के लिए Inbox में एक ही याद मिलेगी।',
    notOnApp: {
      one: 'अभी Karyavali पर नहीं {n} व्यक्ति को बाद में WhatsApp पर भेज सकते हैं।',
      other: 'अभी Karyavali पर नहीं {n} लोगों को बाद में WhatsApp पर भेज सकते हैं।',
    },
    nudge: 'याद दिलाएँ',
    cancel: 'रद्द करें',
  },
  sent: { one: '{n} व्यक्ति को याद दिलाया', other: '{n} लोगों को याद दिलाया' },
  offer: {
    body: 'अभी Karyavali पर नहीं: {names}। उन्हें WhatsApp पर याद दिलाएँ?',
    confirm: 'WhatsApp पर भेजें',
    cancel: 'अभी नहीं',
  },
  whatsApp: {
    title: 'WhatsApp पर याद दिलाएँ',
    tasks: { one: '{n} खुला काम', other: '{n} खुले काम' },
    noPhone: 'फ़ोन नंबर नहीं',
    opened: 'भेजा',
    done: 'हो गया',
    message: 'नमस्ते {name}, *{project}* में आपके खुले कामों की याद:\n{list}\n\n{link}',
    messageMixed: 'नमस्ते {name}, आपके खुले कामों की याद:\n{list}\n\n{link}',
    more: '…और {n}',
  },
  offline: 'याद दिलाने के लिए इंटरनेट से जुड़ें।',
  already: 'आप आज सबको याद दिला चुके हैं। कल फिर याद दिला सकते हैं।',
  failed: 'याद नहीं दिला सके। फिर से कोशिश करें।',
};
