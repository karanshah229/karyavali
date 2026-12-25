import {
  CHECK_EVERY_MS,
  criticalNumber,
  isCriticalFor,
  LATER_MS,
  manifestCriticalNumber,
  mayAskAgain,
  mayCheck,
  mayInterrupt,
  type Activity,
} from './update-prompt';

describe('the critical number', () => {
  it('reads extra.criticalUpdate; missing or not a whole number above 0 is 0', () => {
    expect(criticalNumber({ criticalUpdate: 3 })).toBe(3);
    for (const extra of [undefined, null, {}, { criticalUpdate: '3' }, { criticalUpdate: 1.5 }])
      expect(criticalNumber(extra)).toBe(0);
    expect(criticalNumber({ criticalUpdate: -1 })).toBe(0);
  });

  it('reads the app config inside an EAS Update manifest', () => {
    const manifest = { id: 'u', extra: { eas: {}, expoClient: { extra: { criticalUpdate: 2 } } } };
    expect(manifestCriticalNumber(manifest)).toBe(2);
    // The bundle a build came with, and updates published before KD-67.
    expect(manifestCriticalNumber({ id: 'u', commitTime: 1, assets: [] })).toBe(0);
    expect(manifestCriticalNumber({ extra: { expoClient: { extra: {} } } })).toBe(0);
    expect(manifestCriticalNumber(undefined)).toBe(0);
  });

  it('asks only when the downloaded number is higher than the running one', () => {
    expect(isCriticalFor(0, 0)).toBe(false);
    expect(isCriticalFor(1, 1)).toBe(false);
    expect(isCriticalFor(0, 1)).toBe(true);
    expect(isCriticalFor(1, 3)).toBe(true);
    // A roll back to an older update.
    expect(isCriticalFor(2, 1)).toBe(false);
  });
});

describe('timing', () => {
  const now = 1_800_000_000_000;

  it('checks at most every 15 minutes', () => {
    expect(mayCheck(null, now)).toBe(true);
    expect(mayCheck(now - CHECK_EVERY_MS + 1, now)).toBe(false);
    expect(mayCheck(now - CHECK_EVERY_MS, now)).toBe(true);
  });

  it('asks again an hour after Later', () => {
    expect(mayAskAgain(now - LATER_MS + 1, now)).toBe(false);
    expect(mayAskAgain(now - LATER_MS, now)).toBe(true);
  });

  it('a clock set back does not silence it', () => {
    expect(mayCheck(now + 1, now)).toBe(true);
    expect(mayAskAgain(now + 1, now)).toBe(true);
  });
});

describe('waiting', () => {
  const idle: Activity = { appActive: true, typing: false, inProgress: false, uploading: false };

  it('may show only when nothing is in progress', () => {
    expect(mayInterrupt(idle)).toBe(true);
    expect(mayInterrupt({ ...idle, appActive: false })).toBe(false);
    expect(mayInterrupt({ ...idle, typing: true })).toBe(false);
    expect(mayInterrupt({ ...idle, inProgress: true })).toBe(false);
    expect(mayInterrupt({ ...idle, uploading: true })).toBe(false);
  });
});
