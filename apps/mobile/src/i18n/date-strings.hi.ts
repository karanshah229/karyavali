import type { Translation } from './catalog';
import type { DateStrings } from './date-strings';

export const hi: Translation<DateStrings> = {
  today: 'आज',
  tomorrow: 'कल',
  yesterday: 'बीता कल',
  ago: {
    justNow: 'अभी-अभी',
    justNowStart: 'अभी-अभी',
    minutes: '{n} मिनट पहले',
    hours: '{n} घंटे पहले',
    yesterday: 'कल',
    dayOne: '{n} दिन पहले',
    days: '{n} दिन पहले',
  },
};
