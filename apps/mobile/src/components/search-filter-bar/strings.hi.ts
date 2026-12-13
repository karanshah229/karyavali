import type { Translation } from '@/i18n/catalog';

import type { SearchFilterBarStrings } from './strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<SearchFilterBarStrings> = {
  clearSearch: 'खोज साफ़ करें',
  filter: 'फ़िल्टर',
  filterActive: 'फ़िल्टर, {n} चालू',
  filterSaved: 'फ़िल्टर, सेव किया फ़िल्टर {name} चालू',
  sort: 'क्रम',
  sortActive: 'क्रम, {sort}',
  saved: {
    section: 'सेव किए फ़िल्टर',
    item: 'सेव किया फ़िल्टर, {name}',
    hintApply: 'यह फ़िल्टर लगाता है',
    hintClear: 'यह फ़िल्टर हटाता है',
    moveUp: 'ऊपर ले जाएँ',
    moveDown: 'नीचे ले जाएँ',
    moveUpLabel: '{name} ऊपर ले जाएँ',
    moveDownLabel: '{name} नीचे ले जाएँ',
    options: '{name} के विकल्प',
  },
};
