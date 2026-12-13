import type { Translation } from '@/i18n/catalog';

import type { ProjectListStrings } from './list-strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<ProjectListStrings> = {
  searchPlaceholder: 'प्रोजेक्ट खोजें',
  searchLabel: 'प्रोजेक्ट खोजें',
  filterTitle: 'फ़िल्टर',
  sortTitle: 'क्रम',
  members: 'सदस्य',
  kinds: { shared: 'साझा', solo: 'सिर्फ़ मैं' },
  tasks: 'काम',
  due: {
    overdue: 'बकाया काम वाले',
    today: 'आज के काम वाले',
    this_week: 'इस हफ़्ते के काम वाले',
  },
  mine: 'मेरे काम वाले',
  sortBy: 'क्रम',
  sorts: { default: 'डिफ़ॉल्ट', name: 'नाम', updated: 'हाल में अपडेट' },
  reset: 'रीसेट',
  saveFilter: 'फ़िल्टर सेव करें…',
  showNone: 'कोई प्रोजेक्ट नहीं',
  showOne: '{n} प्रोजेक्ट दिखाएँ',
  show: '{n} प्रोजेक्ट दिखाएँ',
  done: 'हो गया',
  noMatchTitle: 'कोई मिलता प्रोजेक्ट नहीं',
  noMatchBody: 'दूसरा शब्द आज़माएँ या फ़िल्टर हटाएँ।',
  clearFilters: 'फ़िल्टर हटाएँ',
  sortedBy: 'क्रम',
  defaultName: 'मेरा व्यू',
};
