import type { Translation } from '@/i18n/catalog';

import type { MediaEditStrings } from './strings';

export const hi: Translation<MediaEditStrings> = {
  title: 'फ़ोटो',
  counter: '{m} में से {n}',
  close: 'बंद करें',
  undo: 'पहले जैसा करें',
  redo: 'फिर से करें',
  remove: 'फ़ोटो हटाएँ',
  tools: 'टूल',
  crop: 'काटें',
  gif: 'GIF में बदलाव नहीं किया जा सकता।',
  unreadable: 'यह फ़ोटो दिखाई नहीं जा सकती।',
  loading: 'फ़ोटो लोड हो रही है',
  photo: '{m} में से फ़ोटो {n}',
  photoEdited: '{m} में से फ़ोटो {n}, बदली हुई',
  more: 'और फ़ोटो जोड़ें',
  add: 'जोड़ें',
  addMany: '{n} जोड़ें',
  done: 'हो गया',
  rotate: 'घुमाएँ',
  free: 'खुला आकार',
  original: 'मूल आकार',
  square: 'चौकोर',
  frame: 'काटने का फ़्रेम',
  sides: { left: 'बाएँ', top: 'ऊपर', right: 'दाएँ', bottom: 'नीचे' },
  sideCut: '{side} {n}%',
  cutMore: {
    left: 'बाएँ से और काटें',
    top: 'ऊपर से और काटें',
    right: 'दाएँ से और काटें',
    bottom: 'नीचे से और काटें',
  },
  cutLess: {
    left: 'बाएँ से कम काटें',
    top: 'ऊपर से कम काटें',
    right: 'दाएँ से कम काटें',
    bottom: 'नीचे से कम काटें',
  },
  discard: {
    title: 'बदलाव छोड़ दें?',
    body: 'कुछ भी नहीं जोड़ा जाएगा।',
    confirm: 'छोड़ दें',
    cancel: 'बदलते रहें',
  },
  removeEdited: {
    title: 'यह फ़ोटो हटाएँ?',
    body: 'इसमें किए गए आपके बदलाव मिट जाएँगे।',
    confirm: 'हटाएँ',
    cancel: 'रद्द करें',
  },
};
