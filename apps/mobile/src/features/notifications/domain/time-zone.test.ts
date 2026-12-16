import { sameTimeZone } from './time-zone';

const DEC = Date.UTC(2026, 11, 16, 10);

it('treats two names of one zone as the same', () => {
  expect(sameTimeZone('Asia/Calcutta', 'Asia/Kolkata', DEC)).toBe(true);
  expect(sameTimeZone('Asia/Kolkata', 'Asia/Dubai', DEC)).toBe(false);
});

it('notices zones that differ only in summer, and unknown names', () => {
  // Both UTC+1 in December; only Berlin changes its clocks.
  expect(sameTimeZone('Europe/Berlin', 'Africa/Lagos', DEC)).toBe(false);
  expect(sameTimeZone('Nowhere/Town', 'Asia/Kolkata', DEC)).toBe(false);
});
