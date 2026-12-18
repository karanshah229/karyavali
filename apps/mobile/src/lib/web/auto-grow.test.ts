import { autoGrows, grownHeight } from './auto-grow';

describe('auto-growing text boxes on the web (KD-6)', () => {
  it('applies to multi-line boxes without a fixed number of lines', async () => {
    expect(autoGrows({ multiline: true })).toBe(true);
    expect(autoGrows({})).toBe(false);
    expect(autoGrows({ multiline: true, rows: 4 })).toBe(false);
    expect(autoGrows({ multiline: true, numberOfLines: 3 })).toBe(false);
  });

  it('adds the border (border-box) or removes the padding (content-box)', async () => {
    const m = { scrollHeight: 44, border: 2, padding: 16 };
    expect(grownHeight({ ...m, boxSizing: 'border-box' })).toBe(46);
    expect(grownHeight({ ...m, boxSizing: 'content-box' })).toBe(28);
    expect(grownHeight({ ...m, scrollHeight: 44.2, boxSizing: 'border-box' })).toBe(47);
  });
});
