import { fitPaste, pasteKind, pastedFileName, roomFor } from './notes-paste';

describe('pasteKind (KD-8)', () => {
  it('attaches files only when no text comes with them', () => {
    expect(pasteKind({ files: 1, plain: '', markdown: null })).toBe('files');
    expect(pasteKind({ files: 1, plain: '  \n', markdown: null })).toBe('files');
    // Word and Excel put a picture of the copied cells next to the text: paste the text.
    expect(pasteKind({ files: 1, plain: 'A\tB', markdown: '| A | B |' })).toBe('markdown');
    expect(pasteKind({ files: 1, plain: 'A\tB', markdown: null })).toBe('default');
  });
  it('converts formatted HTML and leaves plain text to the browser', () => {
    expect(pasteKind({ files: 0, plain: 'x', markdown: '**x**' })).toBe('markdown');
    expect(pasteKind({ files: 0, plain: 'x', markdown: null })).toBe('default');
  });
});

describe('pastedFileName', () => {
  const at = new Date(2026, 11, 18, 15, 30, 45);
  it('dates screenshots with a generic name', () => {
    expect(pastedFileName('image.png', 'image/png', at)).toBe('image-20261218-153045.png');
    expect(pastedFileName('', 'image/jpeg', at, 1)).toBe('image-20261218-153045-2.jpg');
    expect(pastedFileName('blob', 'image/webp', at)).toBe('image-20261218-153045.webp');
  });
  it('keeps a real file name', () => {
    expect(pastedFileName('receipt.pdf', 'application/pdf', at)).toBe('receipt.pdf');
    expect(pastedFileName('Holiday photo.jpg', 'image/jpeg', at)).toBe('Holiday photo.jpg');
  });
});

describe('roomFor', () => {
  it('counts the selection as freed', () => {
    expect(roomFor(9990, 0, 10000)).toBe(10);
    expect(roomFor(9990, 20, 10000)).toBe(30);
    expect(roomFor(10000, 0, 10000)).toBe(0);
  });
});

describe('fitPaste', () => {
  it('starts a pasted heading or list on its own line', () => {
    expect(fitPaste('### Title\n- item', 'hello', '')).toBe('\n### Title\n- item');
    expect(fitPaste('- item', 'line\n', '')).toBe('- item');
    expect(fitPaste('- item', '', '')).toBe('- item');
  });
  it('keeps pasted lines apart from the text after the cursor', () => {
    expect(fitPaste('**a**\n**b**', 'x ', ' y')).toBe('**a**\n**b**\n');
    expect(fitPaste('# T', 'x', '\ny')).toBe('\n# T');
  });
  it('leaves inline text inline', () => {
    expect(fitPaste('**bold** word', 'say ', ' now')).toBe('**bold** word');
  });
});
