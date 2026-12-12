import {
  capNational,
  countryFor,
  detectInternational,
  deviceCountry,
  deviceRegion,
  evaluatePhone,
  flagOf,
  formatInternational,
  formatNational,
  INDIA,
  nationalOf,
  normalizePhone,
  searchCountries,
  suggestedCountries,
} from './phone';

jest.mock('expo-localization', () => ({
  getLocales: () => [{ regionCode: 'GB' }],
}));

const UK = countryFor('GB');

describe('phone (via @karyavali/shared)', () => {
  it('resolves the shared package and normalises an Indian number', () => {
    expect(normalizePhone('98765 43210')).toBe('+919876543210');
  });

  it('reads the device region and country, India as fallback', () => {
    expect(deviceRegion()).toBe('GB');
    expect(deviceCountry().callingCode).toBe('44');
    expect(countryFor('ZZ')).toBe(INDIA);
    expect(countryFor(null)).toBe(INDIA);
  });
});

describe('suggestedCountries (D1)', () => {
  const regions = (sim: string | null) => suggestedCountries(sim).map((c) => c.region);

  it('puts the SIM country first when it is not India, then the device country', () => {
    expect(regions('us')).toEqual(['US', 'GB']);
  });

  it('skips India, unknown and duplicate SIM countries', () => {
    expect(regions('IN')).toEqual(['GB']);
    expect(regions('ZZ')).toEqual(['GB']);
    expect(regions('GB')).toEqual(['GB']);
    expect(regions(null)).toEqual(['GB']);
  });
});

describe('evaluatePhone', () => {
  it('accepts the dev test numbers', () => {
    expect(evaluatePhone('9000000001', INDIA)).toEqual({ e164: '+919000000001', problem: null });
    expect(evaluatePhone('90000 00005', INDIA).e164).toBe('+919000000005');
  });

  it('accepts a trunk zero for India', () => {
    expect(evaluatePhone('09876543210', INDIA).e164).toBe('+919876543210');
  });

  it('reports too short and too long', () => {
    expect(evaluatePhone('98765', INDIA)).toEqual({ e164: null, problem: 'short' });
    expect(evaluatePhone('987654321012345', INDIA)).toEqual({ e164: null, problem: 'long' });
  });

  it('is empty without digits', () => {
    expect(evaluatePhone('', INDIA)).toEqual({ e164: null, problem: null });
  });

  it('checks length for other countries', () => {
    expect(evaluatePhone('7700900123', UK).e164).toBe('+447700900123');
    expect(evaluatePhone('77', UK).problem).toBe('short');
  });
});

describe('detectInternational', () => {
  it('switches country on a pasted international number', () => {
    const result = detectInternational('+44 7700 900123');
    expect(result?.country.region).toBe('GB');
    expect(result?.national).toBe('7700900123');
  });

  it('understands 00 prefix', () => {
    expect(detectInternational('0091 98765 43210')?.country.region).toBe('IN');
  });

  it('ignores national input', () => {
    expect(detectInternational('98765')).toBeNull();
  });
});

describe('country helpers', () => {
  it('searches by name, alias and code', () => {
    expect(searchCountries('india').map((c) => c.region)).toContain('IN');
    expect(searchCountries('uk').map((c) => c.region)).toContain('GB');
    expect(searchCountries('+44').map((c) => c.region)).toContain('GB');
    expect(searchCountries('zzzz')).toHaveLength(0);
    expect(searchCountries('').length).toBeGreaterThan(200);
  });

  it('builds flags', () => {
    expect(flagOf('IN')).toBe('🇮🇳');
    expect(flagOf('bad')).toBe('');
  });

  it('formats numbers', () => {
    expect(formatNational('', 'IN')).toBe('');
    expect(formatNational('9876543210', 'IN').replace(/\D/g, '')).toBe('9876543210');
    expect(formatInternational('+919876543210')).toBe('+91 98765 43210');
    expect(formatInternational('nope')).toBe('nope');
    expect(nationalOf('+919876543210', INDIA)).toBe('9876543210');
    expect(nationalOf('+447700900123', INDIA)).toBe('447700900123');
  });
});

describe('capNational (F-1b)', () => {
  it('keeps at most 10 digits for India', () => {
    expect(capNational('98765432101', INDIA)).toBe('9876543210');
    expect(capNational('98765', INDIA)).toBe('98765');
  });

  it('drops the trunk 0 and a pasted 91 before capping', () => {
    expect(capNational('09876543210', INDIA)).toBe('9876543210');
    expect(capNational('919876543210', INDIA)).toBe('9876543210');
    // A number that itself starts with 91 is kept.
    expect(capNational('9198765432', INDIA)).toBe('9198765432');
  });

  it('leaves other countries as typed', () => {
    expect(capNational('77009001234567', UK)).toBe('77009001234567');
  });
});
