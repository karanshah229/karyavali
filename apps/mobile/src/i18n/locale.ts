import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { whenNothingInProgress } from '@/lib/in-progress';
import { persistStorage } from '@/lib/persist';

/** App languages (D16): English (default), Hindi, French, German. */
export const APP_LOCALES = ['en', 'hi', 'fr', 'de'] as const;
export type AppLocale = (typeof APP_LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = 'en';

/** Each language in its own script (shown as is, never translated). */
export const LOCALE_NATIVE_NAMES: Record<AppLocale, string> = {
  en: 'English',
  hi: 'हिन्दी',
  fr: 'Français',
  de: 'Deutsch',
};

/** English names, read by screen readers next to the native name. */
export const LOCALE_ENGLISH_NAMES: Record<AppLocale, string> = {
  en: 'English',
  hi: 'Hindi',
  fr: 'French',
  de: 'German',
};

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (APP_LOCALES as readonly string[]).includes(value);
}

/** 'hi-IN' → 'hi'; null for languages the app does not have. */
export function localeFromTag(tag: string | null | undefined): AppLocale | null {
  if (!tag) return null;
  const base = tag.split(/[-_]/)[0]?.toLowerCase();
  return isAppLocale(base) ? base : null;
}

type LocaleState = {
  locale: AppLocale;
  /** The person picked it on this phone (onboarding or Settings); a server value never overrides. */
  chosen: boolean;
  /** Picked here but not yet saved to people/{pid}.locale (offline or failed). */
  unsynced: boolean;
  /** An explicit choice: applies at once and is queued for the server. */
  choose(locale: AppLocale): void;
  /** The server has this choice. */
  markSynced(locale: AppLocale): void;
  /**
   * people/{pid}.locale from another phone: used only when nothing was picked here. A new language
   * rebuilds every screen, so it waits while something is in progress: it once threw away a voice
   * note that was being recorded (KD-87). The newest one wins.
   */
  adopt(tag: string | null | undefined): void;
};

/** Takes back a language that is still waiting. */
let cancelWaiting = () => {};

/**
 * The app language, stored on the phone (key `karyavali.locale`) and mirrored to people.locale for
 * server text (push, daily summary). Kept on sign-out: it is a phone setting, like Appearance.
 */
export const useLocaleStore = create<LocaleState>()(
  persist(
    (set, get) => ({
      locale: DEFAULT_LOCALE,
      chosen: false,
      unsynced: false,
      choose: (locale) => {
        cancelWaiting();
        set({ locale, chosen: true, unsynced: true });
      },
      markSynced: (locale) => {
        if (get().locale === locale) set({ unsynced: false });
      },
      adopt: (tag) => {
        const locale = localeFromTag(tag);
        if (!locale || get().chosen) return;
        cancelWaiting();
        if (get().locale === locale) return;
        cancelWaiting = whenNothingInProgress(() => {
          if (!get().chosen) set({ locale });
        });
      },
    }),
    {
      name: 'karyavali.locale',
      storage: persistStorage,
      partialize: ({ locale, chosen, unsynced }) => ({ locale, chosen, unsynced }),
    },
  ),
);

/** Current app language, outside React (e.g. building a push or a share text). */
export function getLocale(): AppLocale {
  return useLocaleStore.getState().locale;
}

/** Current app language; re-renders when it changes. */
export function useLocale(): AppLocale {
  return useLocaleStore((s) => s.locale);
}
