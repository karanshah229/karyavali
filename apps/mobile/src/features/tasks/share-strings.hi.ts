import type { Translation } from '@/i18n/catalog';

import type { ShareStrings } from './share-strings';

/** Hindi. Missing keys fall back to English. */
export const hi: Translation<ShareStrings> = {
  button: 'शेयर करें',
  title: 'WhatsApp पर शेयर करें',
  cancel: 'रद्द करें',
  sendTo: 'किसे भेजें',
  withoutPerson: 'किसी को चुने बिना भेजें',
  copy: 'मैसेज कॉपी करें',
  copied: 'कॉपी हो गया',
  sendMany: '{n} लोगों को भेजें',
  sendOne: '{name} को भेजें',
  chooseSomeone: 'किसी को चुनें',
  chooseChat: 'WhatsApp पर चैट चुनें',
  shareSheet: 'शेयर करें…',
  showFull: 'पूरा मैसेज दिखाएँ',
  noPhone: 'कोई फ़ोन नंबर नहीं',
  dormant: 'अभी Karyavali पर नहीं · इंस्टॉल लिंक मिलेगा',
  next: 'अगला: {name}',
  openWhatsApp: 'WhatsApp खोलें',
  skip: 'छोड़ें',
  progress: '{m} में से {n} भेजे गए',
  sharedWith: '{names} के साथ शेयर किया',
  done: 'हो गया',
  and: '{a} और {b}',
  listMore: '{list} और {last}',
  rowLabel: '{name}, {state}',
  selected: 'चुना गया',
  notSelected: 'नहीं चुना गया',
  message: {
    greeting: 'नमस्ते {name},',
    project: 'प्रोजेक्ट: {name}',
    due: 'अंतिम तिथि: {date}',
    priority: 'प्राथमिकता: {level}',
    status: 'स्टेटस: {name}',
    alsoAssigned: 'इन्हें भी सौंपा गया: {names}',
    blockedBy: 'इनसे रुका हुआ: {names}',
    openInApp: 'Karyavali में खोलें: {appLink}',
    install: 'इसे देखने के लिए Karyavali लें और इसी नंबर से साइन इन करें: {appLink}',
  },
};
