import type { Translation } from '@/i18n/catalog';

import type { NumberChangeStrings } from './strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<NumberChangeStrings> = {
  title: '{name} का नया नंबर है',
  someone: 'कोई',
  question: 'आपके बनाए जो काम पुराने नंबर को सौंपे गए हैं, उनका क्या करें?',
  keepTitle: 'जैसा है वैसा रखें',
  keepBody: 'पुराने काम पुराने नंबर पर रहेंगे। नए काम नए नंबर पर जाएँगे।',
  moveTitle: 'मेरे काम नए नंबर पर ले जाएँ',
  moveBody: '{open} खुले और {done} पूरे काम नए नंबर पर जाएँगे।',
  onKaryavali: '{name} इस नंबर से Karyavali पर हैं।',
  confirm: 'पक्का करें',
  later: 'बाद में तय करें',
  done: 'हो गया',
  step: '{m} में से {n}',
  moving: '{n} काम ले जा रहे हैं…',
  moved: '{n} काम {name} के नए नंबर पर ले जाए गए।',
  offline: 'ऑनलाइन होने पर पूरा होगा।',
  failed: 'काम नहीं ले जा सके। फिर कोशिश करें।',
};
