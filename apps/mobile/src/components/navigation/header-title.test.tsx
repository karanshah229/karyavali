import { headerTitleMinScale } from './header-title';

describe('headerTitleMinScale', () => {
  it('never shrinks at 100 % or smaller', () => {
    expect(headerTitleMinScale(1)).toBe(1);
    expect(headerTitleMinScale(0.85)).toBe(1);
  });

  it('shrinks back to, but not below, the 100 % size', () => {
    expect(headerTitleMinScale(2)).toBe(0.5);
    expect(headerTitleMinScale(1.5) * 1.5).toBeCloseTo(1);
  });
});
