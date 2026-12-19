import type { Translation } from '@/i18n/catalog';

import type { MyTasksStrings } from './strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<MyTasksStrings> = {
  title: 'मेरे काम',
  sections: {
    pinned: 'पिन किए',
    overdue: 'बकाया',
    today: 'आज',
    upcoming: 'आने वाले',
    noDate: 'कोई अंतिम तिथि नहीं',
  },
  sectionLabel: '{title}, {n} काम',
  sectionLabelOne: '{title}, {n} काम',
  completedToday: 'आज पूरे हुए',
  waiting: 'दूसरों के इंतज़ार में',
  firstRunTitle: 'अपना पहला काम जोड़ें',
  firstRunBody: 'आपके बनाए या आपको सौंपे गए काम यहाँ दिखेंगे।',
  firstRunButton: 'अपना पहला काम जोड़ें',
  allDoneTitle: 'सब हो गया',
  allDoneBody: 'अभी करने को कुछ नहीं बचा। आराम करें।',
  noneCreated: 'आपने कोई खुला काम नहीं बनाया है।',
  searchPlaceholder: 'मेरे काम खोजें',
  searchLabel: 'मेरे काम में खोजें',
  noMatchTitle: 'कोई मिलता काम नहीं',
  noMatchBody: 'दूसरा शब्द आज़माएँ या खोज साफ़ करें।',
  completedTitle: 'पूरे हुए',
  sectionExpandHint: 'काम दिखाता है',
  sectionCollapseHint: 'काम छिपाता है',
  options: {
    show: 'दिखाएँ',
    mine: 'मेरे',
    created: 'मेरे बनाए',
    byDue: 'अंतिम तिथि से',
    byProject: 'प्रोजेक्ट से',
    due: 'अंतिम तिथि',
    priority: 'प्राथमिकता',
    hideCompleted: 'पूरे हुए छिपाएँ',
  },
  row: {
    overdue: 'बकाया',
    due: 'अंतिम तिथि {date}',
    priority: '{p} प्राथमिकता',
    tags: 'टैग {list}',
    pinned: 'पिन किया',
    subtasks: '{m} में से {n} चेकलिस्ट आइटम पूरे',
    hint: 'खोलने के लिए दो बार टैप करें।',
    actions: { complete: 'पूरा करें', reopen: 'फिर खोलें', open: 'खोलें' },
  },
  completedAnnouncement: 'पूरा हुआ',
  reopenedAnnouncement: 'फिर खोला गया',
};
