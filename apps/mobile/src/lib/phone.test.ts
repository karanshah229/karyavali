import { deviceRegion, normalizePhone } from './phone';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ regionCode: 'GB' }],
}));

describe('phone (via @karyavali/shared)', () => {
  it('resolves the shared package and normalises an Indian number', () => {
    expect(normalizePhone('98765 43210')).toBe('+919876543210');
  });

  it('reads the device region', () => {
    expect(deviceRegion()).toBe('GB');
  });
});
