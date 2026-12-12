import { Platform } from 'react-native';

import { simCountryIso } from './notify-native';

const mockSimCountryIso = jest.fn<string | null, []>();

// Hoisted above the imports by babel-jest; the native module is read lazily on first call.
jest.mock('expo', () => ({
  requireOptionalNativeModule: () => ({ simCountryIso: () => mockSimCountryIso() }),
}));

describe('simCountryIso (D1)', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
    mockSimCountryIso.mockReset();
  });

  it('returns the SIM country in upper case on Android', () => {
    Platform.OS = 'android';
    mockSimCountryIso.mockReturnValue('us');
    expect(simCountryIso()).toBe('US');
  });

  it('is null without a SIM country or for odd values', () => {
    Platform.OS = 'android';
    mockSimCountryIso.mockReturnValue(null);
    expect(simCountryIso()).toBeNull();
    mockSimCountryIso.mockReturnValue('');
    expect(simCountryIso()).toBeNull();
    mockSimCountryIso.mockReturnValue('usa');
    expect(simCountryIso()).toBeNull();
  });

  it('is null when the native call throws', () => {
    Platform.OS = 'android';
    mockSimCountryIso.mockImplementation(() => {
      throw new Error('no telephony');
    });
    expect(simCountryIso()).toBeNull();
  });

  it('is null on iOS without calling native code', () => {
    Platform.OS = 'ios';
    mockSimCountryIso.mockReturnValue('US');
    expect(simCountryIso()).toBeNull();
    expect(mockSimCountryIso).not.toHaveBeenCalled();
  });
});

describe('Android permissions (D1)', () => {
  it('blocks READ_PHONE_STATE: the SIM country needs no permission', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appConfig = require('../../app.config').default as (ctx: {
      config: Record<string, unknown>;
    }) => { android?: { blockedPermissions?: string[]; permissions?: string[] } };
    const android = appConfig({ config: {} }).android ?? {};
    expect(android.blockedPermissions).toContain('android.permission.READ_PHONE_STATE');
    expect(android.permissions ?? []).not.toContain('android.permission.READ_PHONE_STATE');
  });
});
