import type { Translation } from '@/i18n/catalog';

import type { SearchStrings } from './strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<SearchStrings> = {
  placeholder: 'काम, प्रोजेक्ट, ID',
  clear: 'खोज साफ़ करें',
  scopes: { all: 'सभी', notDone: 'अधूरे', done: 'पूरे', archived: 'आर्काइव' },
  scopeLabel: 'दिखाएँ',
  recent: 'हाल की',
  clearRecent: 'साफ़ करें',
  clearRecentLabel: 'हाल की खोजें साफ़ करें',
  projects: 'प्रोजेक्ट',
  tasks: 'काम',
  showAll: 'सभी देखें',
  goTo: '{id} पर जाएँ',
  importedFrom: '{id} से इंपोर्ट किया गया',
  emptyTitle: 'अपने काम खोजें',
  emptyBody: 'काम और प्रोजेक्ट खोजें, आपसे शेयर किए गए काम भी।',
  noResultsTitle: '"{q}" के लिए कुछ नहीं मिला',
  noResultsBody: 'वर्तनी जाँचें या कोई और शब्द आज़माएँ।',
  resultsCount: '{n} नतीजे',
  resultsOne: '{n} नतीजा',
  recentQueryLabel: '{q} फिर से खोजें',
  recentTaskLabel: '{title} खोलें',
  projectRowLabel: 'प्रोजेक्ट {name}',
  filterTitle: 'फ़िल्टर',
  sortTitle: 'क्रम',
  sortBy: 'क्रम किससे',
  sorts: { relevance: 'सबसे सही', updated: 'हाल में बदले', due: 'अंतिम तिथि' },
  reset: 'रीसेट',
  done: 'हो गया',
  doneLabel: 'हो गया, फ़िल्टर बंद करें',
};
