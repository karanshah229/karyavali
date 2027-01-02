import type { Translation } from '@/i18n/catalog';

import type { VoiceStrings } from './strings';

/** Hindi. Missing keys fall back to English. */
export const hi: Translation<VoiceStrings> = {
  record: 'वॉइस नोट रिकॉर्ड करें',
  title: 'वॉइस नोट',
  from: '{name} का वॉइस नोट',
  mine: 'आपका वॉइस नोट',
  withLength: 'वॉइस नोट, {length}',
  chip: 'वॉइस नोट · {length}',
  fileName: 'वॉइस नोट {date} {time}',
  time: {
    minutes: { one: '{n} मिनट', other: '{n} मिनट' },
    seconds: { one: '{n} सेकंड', other: '{n} सेकंड' },
    of: '{length} में से {at}',
  },
  ask: {
    body: 'Karyavali माइक्रोफ़ोन का इस्तेमाल सिर्फ़ तब करता है जब आप वॉइस नोट रिकॉर्ड करते हैं।',
    go: 'जारी रखें',
  },
  refused: {
    title: 'माइक्रोफ़ोन बंद है',
    body: 'वॉइस नोट रिकॉर्ड करने के लिए सेटिंग में Karyavali का माइक्रोफ़ोन चालू करें।',
    openSettings: 'सेटिंग खोलें',
  },
  recording: {
    title: 'रिकॉर्डिंग चल रही है',
    paused: 'रुकी हुई है',
    starting: 'शुरू हो रही है…',
    saving: 'तैयार हो रहा है…',
    limit: '5 मिनट तक',
    left: { one: '{n} सेकंड बाकी', other: '{n} सेकंड बाकी' },
    interrupted: 'आपने ऐप छोड़ा या कॉल आई, इसलिए रिकॉर्डिंग रुक गई। कुछ भी खोया नहीं है।',
    pause: 'रोकें',
    resume: 'आगे बढ़ें',
    stop: 'खत्म करें',
    delete: 'हटाएँ',
  },
  ready: {
    body: 'जब तक आप इसे जोड़ते नहीं, सिर्फ़ आप इसे सुन सकते हैं।',
    full: '5 मिनट पूरे हो गए, इसलिए रिकॉर्डिंग खत्म हो गई।',
    again: 'फिर से रिकॉर्ड करें',
    add: 'जोड़ें',
  },
  said: {
    started: 'रिकॉर्डिंग चल रही है',
    paused: 'रिकॉर्डिंग रुक गई',
    resumed: 'रिकॉर्डिंग फिर से चल रही है',
    stopped: 'रिकॉर्डिंग खत्म हुई, {length}',
  },
  problems: {
    no_microphone: 'कोई माइक्रोफ़ोन नहीं मिला।',
    not_started: 'माइक्रोफ़ोन अभी इस्तेमाल नहीं हो सकता। शायद कोई दूसरा ऐप उसे इस्तेमाल कर रहा है।',
    not_saved: 'रिकॉर्डिंग सेव नहीं हो सकी।',
    too_short: 'यह बहुत छोटी थी।',
    tryAgain: 'फिर से कोशिश करें',
  },
  discard: {
    title: 'यह रिकॉर्डिंग हटाएँ?',
    body: 'यह अभी जोड़ी नहीं गई है, इसलिए खो जाएगी।',
    confirm: 'हटाएँ',
    cancel: 'रखें',
  },
  play: {
    play: 'चलाएँ',
    pause: 'रोकें',
    loading: 'लोड हो रहा है',
    position: 'जगह',
    offline: 'यह वॉइस नोट सुनने के लिए इंटरनेट से जुड़ें।',
    not_there: 'यह अभी अपलोड नहीं हुआ है।',
    failed: 'यह वॉइस नोट चल नहीं सकता।',
    more: 'इस वॉइस नोट के और विकल्प',
  },
};
