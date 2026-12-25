import { isShowablePdf, takesKeyboardBack } from './pdf-file';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('PDFs shown in the viewer (KD-33)', () => {
  it('takes a PDF by its content', () => {
    expect(isShowablePdf(bytes('%PDF-1.7\n1 0 obj'))).toBe(true);
    // Some writers put a few bytes before the header; PDF readers accept that.
    expect(isShowablePdf(bytes(`\n\n%PDF-1.4\n`))).toBe(true);
  });

  it('refuses anything else, whatever its stored type says', () => {
    expect(isShowablePdf(bytes('<html><script>alert(1)</script></html>'))).toBe(false);
    expect(isShowablePdf(bytes(`${' '.repeat(2000)}%PDF-1.4`))).toBe(false);
    expect(isShowablePdf(bytes(''))).toBe(false);
  });

  it('leaves out PDFs with a password', () => {
    expect(isShowablePdf(bytes('%PDF-1.7\ntrailer << /Encrypt 5 0 R >>'))).toBe(false);
  });

  it('takes the keyboard back after a click, not after Tab', () => {
    expect(takesKeyboardBack(10_000, null)).toBe(true);
    expect(takesKeyboardBack(10_000, 9_990)).toBe(false);
    // Tab was used earlier, for something else.
    expect(takesKeyboardBack(10_000, 5_000)).toBe(true);
  });
});
