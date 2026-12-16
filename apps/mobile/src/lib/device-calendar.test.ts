import { deviceFirstWeekday } from './device-calendar.web';
import { deviceClock } from './device-clock.web';

describe('week and clock in browsers', () => {
  it('counts from Sunday = 1, like expo-localization on phones', () => {
    expect(deviceFirstWeekday('en-IN')).toBe(1);
    expect(deviceFirstWeekday('en-US')).toBe(1);
    expect(deviceFirstWeekday('en-GB')).toBe(2);
  });

  it('follows the clock of the language', () => {
    expect(deviceClock('en-US').uses24h).toBe(false);
    expect(deviceClock('de-DE').uses24h).toBe(true);
  });
});
