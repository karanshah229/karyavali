import { defineStrings } from './catalog';
import { de } from './date-strings.de';
import { fr } from './date-strings.fr';
import { hi } from './date-strings.hi';

/**
 * Date words used by the `format.ts` date helpers (ux-spec 16.1; D16). Feature modules keep their
 * own labels; these are the shared relative-day and "time ago" words.
 */
const en = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  yesterday: 'Yesterday',
  ago: {
    /** Inside a line ("Edited just now"). */
    justNow: 'just now',
    /** On its own ("Just now"). */
    justNowStart: 'Just now',
    minutes: '{n} min ago',
    hours: '{n} h ago',
    yesterday: 'yesterday',
    dayOne: '{n} day ago',
    days: '{n} days ago',
  },
} as const;

export type DateStrings = typeof en;
export const DS = defineStrings('dates', en, { hi, fr, de });
