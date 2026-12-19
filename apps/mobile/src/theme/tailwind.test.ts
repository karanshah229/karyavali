import { layout, radius } from './tokens';

// tailwind.config.js is CommonJS and cannot import tokens.ts, so this keeps the two in step.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('../../tailwind.config.js') as {
  theme: { extend: { borderRadius: Record<string, string>; spacing: Record<string, string> } };
};
const { borderRadius, spacing } = config.theme.extend;

describe('tailwind.config.js', () => {
  it('has the semantic radius scale from tokens.ts (O3: 6 / 12 / 16 / full)', () => {
    for (const [name, value] of Object.entries(radius)) {
      expect(borderRadius[name]).toBe(`${value}px`);
    }
  });

  it('no longer has the retired 10 radius', () => {
    expect(Object.values(borderRadius)).not.toContain('10px');
  });

  it('has the named layout spacing from tokens.ts', () => {
    for (const [name, value] of Object.entries(layout)) {
      expect(spacing[name]).toBe(`${value}px`);
    }
  });
});
