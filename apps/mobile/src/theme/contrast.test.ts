import { AA, contrastRatio, readableOn, relativeLuminance } from './color';
import { CONTRAST_PAIRS } from './contrast-pairs';
import { colors, type ColorScheme } from './tokens';

describe('contrastRatio (WCAG 2.x)', () => {
  it('matches the reference extremes', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(relativeLuminance('#000000')).toBe(0);
  });

  it('is symmetric', () => {
    expect(contrastRatio('#0062C4', '#FFFFFF')).toBe(contrastRatio('#FFFFFF', '#0062C4'));
  });

  it('agrees with the ratios published in design-tokens.md §3', () => {
    expect(contrastRatio('#0B1220', '#FFFFFF')).toBeCloseTo(18.72, 1);
    expect(contrastRatio('#5B6472', '#FFFFFF')).toBeCloseTo(5.98, 1);
    expect(contrastRatio('#FFFFFF', '#0062C4')).toBeCloseTo(5.93, 1);
    expect(contrastRatio('#04121F', '#4DA3FF')).toBeCloseTo(7.2, 1);
    expect(contrastRatio('#7A8494', '#FFFFFF')).toBeCloseTo(3.78, 1);
  });

  it('flags a known failing pair (#777 on white is just under 4.5)', () => {
    expect(contrastRatio('#777777', '#FFFFFF')).toBeLessThan(AA.text);
  });

  it('readableOn picks the higher-contrast foreground', () => {
    expect(readableOn('#0062C4')).toBe('#FFFFFF');
    expect(readableOn('#F5C451')).toBe('#0B1220');
  });
});

describe.each<ColorScheme>(['light', 'dark'])('%s theme tokens meet WCAG AA', (scheme) => {
  const palette = colors[scheme];
  const cases = CONTRAST_PAIRS[scheme].map((p) => ({
    ...p,
    ratio: contrastRatio(palette[p.fg], palette[p.bg]),
  }));

  it('has pairs to check', () => {
    expect(cases.length).toBeGreaterThan(40);
  });

  it.each(cases)('$fg on $bg ≥ $min', ({ ratio, min }) => {
    expect(ratio).toBeGreaterThanOrEqual(min);
  });
});

describe('surfaces (audit P5)', () => {
  it('dark: the selected segment is lighter than its track, never pressed in (KD-10.9)', () => {
    const { muted, segmentSelected, accent } = colors.dark;
    expect(relativeLuminance(segmentSelected)).toBeGreaterThan(relativeLuminance(accent));
    expect(contrastRatio(segmentSelected, muted)).toBeGreaterThanOrEqual(1.4);
  });

  it('light: the selected segment is lighter than its track', () => {
    const { muted, segmentSelected } = colors.light;
    expect(relativeLuminance(segmentSelected)).toBeGreaterThan(relativeLuminance(muted));
  });
});
