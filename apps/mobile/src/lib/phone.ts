import { getLocales } from 'expo-localization';

import { DEFAULT_COUNTRY_CODE, isValidE164, maskPhone, normalizePhone } from '@karyavali/shared';

export { DEFAULT_COUNTRY_CODE, isValidE164, maskPhone, normalizePhone };

/** Region code (ISO 3166-1 alpha-2) of the device, India when unknown (ux-spec O2). */
export function deviceRegion(): string {
  return getLocales()[0]?.regionCode ?? 'IN';
}
