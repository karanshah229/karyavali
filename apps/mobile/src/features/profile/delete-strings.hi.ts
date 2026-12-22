import type { Translation } from '@/i18n/catalog';

import type { DeleteAccountStrings } from './delete-strings';

/** Hindi (Devanagari). The word to type stays DELETE (Latin capitals type the same everywhere). */
export const hi: Translation<DeleteAccountStrings> = {
  row: 'अकाउंट मिटाएँ',
  title: 'अकाउंट मिटाएँ',
  offline: 'अकाउंट मिटाने के लिए इंटरनेट से जुड़ें।',
  warningTitle: 'यह वापस नहीं हो सकता',
  warningBody:
    'आपकी प्रोफ़ाइल, आपका नंबर और आपकी निजी सूचियाँ मिट जाएँगी, साथ में नीचे दिए प्रोजेक्ट भी। आप साइन आउट हो जाएँगे।',
  checking: 'आपके प्रोजेक्ट देखे जा रहे हैं…',
  checkFailed: 'आपके प्रोजेक्ट नहीं देखे जा सके।',
  tryAgain: 'फिर कोशिश करें',
  deleted: 'मिटेंगे, अपने कामों के साथ',
  deletedFooter: 'आपका Personal प्रोजेक्ट और वे प्रोजेक्ट जिनमें कोई और नहीं जुड़ा।',
  newOwner: 'नए मालिक',
  newOwnerFooter: 'वे प्रोजेक्ट के मालिक बनेंगे, फिर आप उसे छोड़ देंगे।',
  leave: 'आप छोड़ेंगे',
  leaveFooter: 'ये प्रोजेक्ट और इनके काम सदस्यों के पास रहेंगे।',
  stays: 'क्या रहेगा',
  staysBody: 'साझा प्रोजेक्ट में आपके जोड़े काम, टिप्पणियाँ और समय रहेंगे। दूसरों को वे "कोई" के नाम से दिखेंगे।',
  unassignedOne: 'आपको 1 काम से हटाया जाएगा।',
  unassigned: 'आपको {n} कामों से हटाया जाएगा।',
  export: 'पहले अपना डेटा एक्सपोर्ट करें',
  continue: 'आगे बढ़ें',
  confirmTitle: 'अपना अकाउंट मिटाएँ?',
  confirmBody: 'आपका अकाउंट और ऊपर दिया डेटा हमेशा के लिए मिट जाएगा।',
  typePrompt: 'पक्का करने के लिए {word} लिखें।',
  word: 'DELETE',
  inputLabel: 'पक्का करने के लिए {word} लिखें',
  cancel: 'रद्द करें',
  confirm: 'अकाउंट मिटाएँ',
  deleting: 'मिटाया जा रहा है…',
  failed: 'आपका अकाउंट नहीं मिटाया जा सका। फिर कोशिश करें।',
  partial: 'आपका कुछ डेटा अभी नहीं मिटा। फिर कोशिश करें।',
  done: 'आपका अकाउंट मिटा दिया गया।',
};
