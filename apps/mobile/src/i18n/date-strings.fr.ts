import type { Translation } from './catalog';
import type { DateStrings } from './date-strings';

export const fr: Translation<DateStrings> = {
  today: "Aujourd'hui",
  tomorrow: 'Demain',
  yesterday: 'Hier',
  ago: {
    justNow: "à l'instant",
    justNowStart: "À l'instant",
    minutes: 'il y a {n} min',
    hours: 'il y a {n} h',
    yesterday: 'hier',
    dayOne: 'il y a {n} jour',
    days: 'il y a {n} jours',
  },
};
