import { LOCALES, type Locale } from '@karyavali/shared';

import { getLocale } from './locale';

/**
 * Locale-aware string catalogues (D16). A catalogue is the English object plus optional
 * translations; reading it returns the active language's text, falling back to English key by key:
 *
 *   const en = { title: 'My Tasks', … } as const;
 *   export const myTasksStrings = defineStrings('my-tasks', en, { hi, fr, de });
 *   myTasksStrings.title // 'मेरे काम' when the language is Hindi
 *
 * Call sites stay as they were (`S.shell.tabs.myTasks`, `myTasksStrings.title`). Read strings at
 * render time, not into module-level constants, or they stay in the language of the first read.
 */

/** A translation: the same shape as English, every key optional, any string. */
export type Translation<T> = T extends string
  ? string
  : T extends readonly unknown[]
    ? { readonly [K in keyof T]?: Translation<T[K]> }
    : T extends object
      ? { readonly [K in keyof T]?: Translation<T[K]> }
      : T;

export type Translations<T> = Partial<Record<Exclude<Locale, 'en'>, Translation<T>>>;

export type CatalogInfo = {
  id: string;
  en: unknown;
  translations: Partial<Record<Locale, unknown>>;
};

const INFO = Symbol.for('karyavali.i18n.catalog');

/** English with the translation laid over it; missing or empty strings stay English. */
export function mergeTranslation<T>(en: T, tr: unknown): T {
  if (tr === undefined || tr === null) return en;
  if (typeof en === 'string') return (typeof tr === 'string' && tr !== '' ? tr : en) as T;
  if (Array.isArray(en)) {
    const list = Array.isArray(tr) ? tr : [];
    return en.map((v, i) => mergeTranslation(v, list[i])) as T;
  }
  if (en && typeof en === 'object' && typeof tr === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(en))
      out[k] = mergeTranslation(v, (tr as Record<string, unknown>)[k]);
    return out as T;
  }
  return en;
}

export function defineStrings<T extends object>(
  id: string,
  en: T,
  translations: Translations<T> = {},
): T {
  const merged = new Map<Locale, T>([['en', en]]);
  const resolve = (): T => {
    const locale = getLocale();
    let dict = merged.get(locale);
    if (!dict) {
      dict = mergeTranslation(en, translations[locale as Exclude<Locale, 'en'>]);
      merged.set(locale, dict);
    }
    return dict;
  };
  const info: CatalogInfo = { id, en, translations };
  return new Proxy({} as T, {
    get: (_t, key) => (key === INFO ? info : Reflect.get(resolve(), key)),
    has: (_t, key) => Reflect.has(resolve(), key),
    ownKeys: () => Reflect.ownKeys(resolve()),
    getOwnPropertyDescriptor: (_t, key) => {
      const d = Reflect.getOwnPropertyDescriptor(resolve(), key);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}

/** The catalogue behind a `defineStrings` object, or undefined for a plain object. */
export function catalogInfo(value: unknown): CatalogInfo | undefined {
  if (!value || typeof value !== 'object') return undefined;
  return (value as Record<symbol, CatalogInfo | undefined>)[INFO];
}

export const TRANSLATED_LOCALES = LOCALES.filter((l) => l !== 'en');
