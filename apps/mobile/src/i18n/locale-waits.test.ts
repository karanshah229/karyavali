import { beginInProgress, QUIET_MS } from '@/lib/in-progress';

import { getLocale, useLocaleStore } from './locale';

/** KD-87: a language from another device rebuilds every screen, so it waits. */
const adopt = (tag: string) => useLocaleStore.getState().adopt(tag);

beforeEach(() => {
  jest.useFakeTimers();
  useLocaleStore.setState({ locale: 'en', chosen: false, unsynced: false });
});
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe('a language from another device', () => {
  it('applies at once when nothing is in progress', () => {
    adopt('fr');
    expect(getLocale()).toBe('fr');
  });

  it('waits until the person is done, and then comes without a new snapshot', () => {
    const end = beginInProgress();
    adopt('fr');
    jest.advanceTimersByTime(60_000);
    expect(getLocale()).toBe('en');
    end();
    expect(getLocale()).toBe('en');
    jest.advanceTimersByTime(QUIET_MS);
    expect(getLocale()).toBe('fr');
  });

  it('goes on waiting when one thing follows another', () => {
    const menu = beginInProgress();
    adopt('fr');
    menu();
    jest.advanceTimersByTime(QUIET_MS - 1);
    const recorder = beginInProgress();
    jest.advanceTimersByTime(60_000);
    expect(getLocale()).toBe('en');
    recorder();
    jest.advanceTimersByTime(QUIET_MS);
    expect(getLocale()).toBe('fr');
  });

  it('also waits when it arrives between two things', () => {
    beginInProgress()();
    adopt('fr');
    expect(getLocale()).toBe('en');
    jest.advanceTimersByTime(QUIET_MS);
    expect(getLocale()).toBe('fr');
  });

  it('the newest one wins, also when that is the present one', () => {
    let end = beginInProgress();
    adopt('fr');
    adopt('de');
    end();
    jest.advanceTimersByTime(QUIET_MS);
    expect(getLocale()).toBe('de');

    end = beginInProgress();
    adopt('fr');
    adopt('de');
    const seen = jest.fn();
    const stop = useLocaleStore.subscribe(seen);
    end();
    jest.advanceTimersByTime(QUIET_MS);
    stop();
    expect(getLocale()).toBe('de');
    expect(seen).not.toHaveBeenCalled();
  });

  it('a choice on this device applies at once and stays', () => {
    const end = beginInProgress();
    adopt('fr');
    useLocaleStore.getState().choose('hi');
    expect(getLocale()).toBe('hi');
    end();
    jest.advanceTimersByTime(QUIET_MS);
    expect(getLocale()).toBe('hi');
  });
});
