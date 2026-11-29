import { readFileSync } from 'node:fs';
import path from 'node:path';

import { hexToHslTriplet, hexToRgb, hslTripletToHex } from './color';
import { buildThemeCss } from './css';
import { colors } from './tokens';

describe('global.css', () => {
  it('is in sync with src/theme/tokens.ts (run `npm run theme:css` to regenerate)', () => {
    const css = readFileSync(path.resolve(__dirname, '../../global.css'), 'utf8');
    expect(css.replace(/\r\n/g, '\n')).toBe(buildThemeCss());
  });

  it.each(['light', 'dark'] as const)('%s HSL triplets round-trip to the token hex', (scheme) => {
    for (const hex of Object.values(colors[scheme])) {
      const back = hexToRgb(hslTripletToHex(hexToHslTriplet(hex)));
      const want = hexToRgb(hex);
      expect(Math.abs(back.r - want.r)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.g - want.g)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.b - want.b)).toBeLessThanOrEqual(1);
    }
  });
});
