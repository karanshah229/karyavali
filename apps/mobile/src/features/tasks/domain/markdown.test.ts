import { applyFormat, markdownToPlain, parseInline, parseMarkdown } from './markdown';

describe('parseInline', () => {
  it('finds bold, italic and links', () => {
    expect(parseInline('a **b** _c_ *d* see https://x.com/p.')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'bold', text: 'b' },
      { kind: 'text', text: ' ' },
      { kind: 'italic', text: 'c' },
      { kind: 'text', text: ' ' },
      { kind: 'italic', text: 'd' },
      { kind: 'text', text: ' see ' },
      { kind: 'link', text: 'https://x.com/p', url: 'https://x.com/p' },
      { kind: 'text', text: '.' },
    ]);
  });
  it('adds https to www links', () => {
    expect(parseInline('www.example.org')).toEqual([
      { kind: 'link', text: 'www.example.org', url: 'https://www.example.org' },
    ]);
  });
  it('keeps plain text as is', () => {
    expect(parseInline('2 * 3 = 6')).toEqual([{ kind: 'text', text: '2 * 3 = 6' }]);
  });
});

describe('parseMarkdown', () => {
  it('reads headings, bullets, numbered items, paragraphs and collapses blank lines', () => {
    const blocks = parseMarkdown('# Plan\n\n\n- one\n* two\n1. first\n2) second\ntext\n\n');
    expect(blocks.map((b) => b.kind)).toEqual([
      'heading',
      'blank',
      'bullet',
      'bullet',
      'numbered',
      'numbered',
      'paragraph',
    ]);
    expect(blocks[5]).toMatchObject({ kind: 'numbered', number: 2 });
  });
  it('turns markdown into plain text', () => {
    expect(markdownToPlain('# Hi\n- **a**\n1. b')).toBe('Hi\n• a\n1. b');
  });
});

describe('applyFormat', () => {
  it('wraps and unwraps bold around the selection', () => {
    const r = applyFormat('buy milk', { start: 4, end: 8 }, 'bold');
    expect(r).toEqual({ text: 'buy **milk**', selection: { start: 6, end: 10 } });
    expect(applyFormat(r.text, r.selection, 'bold')).toEqual({
      text: 'buy milk',
      selection: { start: 4, end: 8 },
    });
  });
  it('inserts italic markers at the cursor', () => {
    expect(applyFormat('ab', { start: 1, end: 1 }, 'italic')).toEqual({
      text: 'a__b',
      selection: { start: 2, end: 2 },
    });
  });
  it('toggles bullets on every selected line', () => {
    const r = applyFormat('a\nb\nc', { start: 0, end: 3 }, 'bulleted');
    expect(r.text).toBe('- a\n- b\nc');
    expect(applyFormat(r.text, { start: 0, end: 7 }, 'bulleted').text).toBe('a\nb\nc');
  });
  it('numbers lines in order and replaces another prefix', () => {
    expect(applyFormat('- a\n- b', { start: 0, end: 7 }, 'numbered').text).toBe('1. a\n2. b');
  });
  it('toggles a heading on the current line only', () => {
    const r = applyFormat('one\ntwo', { start: 5, end: 5 }, 'heading');
    expect(r.text).toBe('one\n# two');
    expect(r.selection).toEqual({ start: 7, end: 7 });
  });
  it('clamps a selection past the end', () => {
    expect(applyFormat('a', { start: 5, end: 9 }, 'bold').text).toBe('a****');
  });
});
