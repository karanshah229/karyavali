import type { Translation } from './catalog';
import type { DateStrings } from './date-strings';

export const de: Translation<DateStrings> = {
  today: 'Heute',
  tomorrow: 'Morgen',
  yesterday: 'Gestern',
  ago: {
    justNow: 'gerade eben',
    justNowStart: 'Gerade eben',
    minutes: 'vor {n} Min.',
    hours: 'vor {n} Std.',
    yesterday: 'gestern',
    dayOne: 'vor {n} Tag',
    days: 'vor {n} Tagen',
  },
};
