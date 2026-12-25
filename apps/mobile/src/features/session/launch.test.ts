import { canHideSplash } from './launch';

describe('canHideSplash (KD-82)', () => {
  it('stays while the session is unknown', () => {
    expect(canHideSplash('loading', false)).toBe(false);
    expect(canHideSplash('loading', true)).toBe(false);
  });

  it('stays for a signed-in person until the first screen is the right one', () => {
    expect(canHideSplash('ready', false)).toBe(false);
    expect(canHideSplash('ready', true)).toBe(true);
  });

  it.each(['signedOut', 'settingUp', 'setupFailed', 'needsProfile'] as const)(
    'goes at once for %s',
    (status) => {
      expect(canHideSplash(status, false)).toBe(true);
    },
  );
});
