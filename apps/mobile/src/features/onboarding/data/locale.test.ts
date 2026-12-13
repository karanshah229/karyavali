import AsyncStorage from '@react-native-async-storage/async-storage';

import { getLocale, localeFromTag, useLocaleStore } from '@/i18n';
import { updateProfile } from '@/lib/firebase/callables';

import { chooseLocale, flushPendingLocale } from './locale';

jest.mock('@/lib/firebase/callables', () => ({ updateProfile: jest.fn() }));

const update = updateProfile as jest.MockedFunction<typeof updateProfile>;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  jest.clearAllMocks();
  useLocaleStore.setState({ locale: 'en', chosen: false, unsynced: false });
});

describe('app language (D16)', () => {
  it('defaults to English', () => {
    expect(getLocale()).toBe('en');
  });

  it('applies a choice at once, stores it on the phone and saves it to the people doc', async () => {
    update.mockResolvedValue(undefined);
    chooseLocale('hi');
    expect(getLocale()).toBe('hi');
    await flush();
    expect(update).toHaveBeenCalledWith({ locale: 'hi' });
    expect(useLocaleStore.getState()).toMatchObject({
      locale: 'hi',
      chosen: true,
      unsynced: false,
    });
    const stored = JSON.parse((await AsyncStorage.getItem('karyavali.locale')) ?? '{}');
    expect(stored.state).toEqual({ locale: 'hi', chosen: true, unsynced: false });
  });

  it('keeps an offline choice pending and sends it on the next flush', async () => {
    update.mockRejectedValueOnce(new Error('unavailable'));
    chooseLocale('fr');
    await flush();
    expect(useLocaleStore.getState()).toMatchObject({ locale: 'fr', unsynced: true });
    update.mockResolvedValueOnce(undefined);
    await flushPendingLocale();
    expect(update).toHaveBeenLastCalledWith({ locale: 'fr' });
    expect(useLocaleStore.getState().unsynced).toBe(false);
  });

  it('does nothing to flush when nothing was picked', async () => {
    await flushPendingLocale();
    expect(update).not.toHaveBeenCalled();
  });

  it('adopts the people doc value only when nothing was picked on this phone', () => {
    useLocaleStore.getState().adopt('de');
    expect(getLocale()).toBe('de');
    useLocaleStore.setState({ locale: 'hi', chosen: true });
    useLocaleStore.getState().adopt('fr');
    expect(getLocale()).toBe('hi');
    useLocaleStore.setState({ locale: 'en', chosen: false });
    useLocaleStore.getState().adopt('ta-IN');
    expect(getLocale()).toBe('en');
  });

  it('reads language tags', () => {
    expect(localeFromTag('hi-IN')).toBe('hi');
    expect(localeFromTag('FR')).toBe('fr');
    expect(localeFromTag('de_DE')).toBe('de');
    expect(localeFromTag('ta')).toBeNull();
    expect(localeFromTag(null)).toBeNull();
  });
});
