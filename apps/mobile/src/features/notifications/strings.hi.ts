import type { Translation } from '@/i18n/catalog';

import type { NotificationStrings } from './strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<NotificationStrings> = {
  title: 'सूचनाएँ',
  profileRow: 'सूचनाएँ',
  on: 'चालू',
  off: 'बंद',
  card: {
    askTitle: 'सूचनाएँ पाएँ',
    askBody: 'काम सौंपे जाने, ज़िक्र और जवाब की खबर पाएँ।',
    askButton: 'सूचनाएँ चालू करें',
    deniedTitle: 'सूचनाएँ बंद हैं',
    deniedBody: 'काम सौंपे जाने और ज़िक्र की खबर के लिए उन्हें सेटिंग्स में चालू करें।',
    deniedButton: 'सेटिंग्स खोलें',
  },
  pushSection: 'पुश सूचनाएँ',
  toggles: {
    assignments: {
      title: 'सौंपे गए काम',
      subtitle: 'जब कोई आपको काम सौंपे या प्रोजेक्ट में जोड़े',
    },
    mentions: {
      title: 'ज़िक्र और जवाब',
      subtitle: 'जब कोई आपको @mention करे या आपकी टिप्पणी का जवाब दे',
    },
    comments: {
      title: 'टिप्पणियाँ',
      subtitle: 'आपको सौंपे, आपके बनाए या आपकी टिप्पणी वाले कामों पर नई टिप्पणियाँ',
    },
    status: {
      title: 'स्टेटस बदलाव',
      subtitle: 'जब आपको सौंपे, आपके बनाए या आपकी टिप्पणी वाले काम दूसरे स्टेटस में जाएँ',
    },
    reminders: {
      title: 'अंतिम तिथि रिमाइंडर',
      subtitle: 'और जब कोई आपको किसी काम की याद दिलाए',
    },
  },
  remindersSection: 'रिमाइंडर',
  remindMe: 'याद दिलाएँ',
  leads: { at_time: 'तय समय पर', '1h': '1 घंटा पहले', '1d': '1 दिन पहले' },
  remindersFootnote:
    'बिना समय वाले कामों की याद अंतिम तिथि पर {time} बजे दिलाई जाती है ("1 दिन पहले" में एक दिन पहले)।',
  moreSettings: 'और सेटिंग्स',
  digest: {
    section: 'रोज़ का सार',
    title: 'रोज़ का सार',
    subtitle: 'हर सुबह: आज क्या करना है, क्या बकाया है और कल क्या बदला',
    time: 'समय',
    timeLabel: 'रोज़ के सार का समय, {time}',
    footnote: 'जिस दिन कुछ करने या मंज़ूर करने को न हो और कोई अपडेट न हो, उस दिन नहीं भेजा जाता।',
    channel: 'रोज़ का सार',
  },
  footer: 'सब कुछ आपके इनबॉक्स में भी दिखता है।',
  priming: {
    assignTitle: '{name} के जवाब देने पर सूचना पाएँ?',
    assignTitleNoName: 'उनके जवाब देने पर सूचना पाएँ?',
    inboxTitle: 'कोई काम सौंपे तो सूचना पाएँ?',
    body: 'काम सौंपे जाने, ज़िक्र और जवाब की खबर पाएँ।',
    turnOn: 'सूचनाएँ चालू करें',
    notNow: 'अभी नहीं',
  },
  channels: {
    assignments: 'सौंपे गए काम',
    mentions: 'ज़िक्र और जवाब',
    comments: 'टिप्पणियाँ',
    status: 'स्टेटस बदलाव',
    reminders: 'रिमाइंडर',
  },
};
