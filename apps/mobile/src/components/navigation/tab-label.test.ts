import { MAX_TAB_LABEL_FONT_SCALE, TAB_LABEL_FONT_SIZE, tabLabelFontSize } from './tab-label';

describe('tabLabelFontSize', () => {
  it('leaves the native size alone up to the cap', () => {
    expect(tabLabelFontSize(1)).toBeUndefined();
    expect(tabLabelFontSize(1.3)).toBeUndefined();
    expect(tabLabelFontSize(Number.NaN)).toBeUndefined();
  });

  it('keeps the effective size at the cap for larger text (200 %)', () => {
    const size = tabLabelFontSize(2);
    expect(size).toBe(7.8);
    expect((size ?? 0) * 2).toBeCloseTo(TAB_LABEL_FONT_SIZE * MAX_TAB_LABEL_FONT_SCALE, 1);
    expect((tabLabelFontSize(1.5) ?? 0) * 1.5).toBeCloseTo(15.6, 1);
  });
});
