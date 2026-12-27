import type { Translation } from '@/i18n/catalog';

import type { FilterStrings } from './filter-strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<FilterStrings> = {
  project: 'प्रोजेक्ट',
  people: 'लोग',
  peopleHelp: 'उनके बनाए या उन्हें भी सौंपे गए काम।',
  any: 'कोई भी',
  selected: '{n} चुने गए',
  searchProjects: 'प्रोजेक्ट खोजें',
  searchPeople: 'लोग खोजें',
  noneFound: 'कुछ नहीं मिला',
  archived: 'आर्काइव',
  hiddenProject: 'ऐसा प्रोजेक्ट जो आपको नहीं दिखता',
};
