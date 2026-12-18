import {
  applyFormat,
  diffText,
  headingLevelOf,
  insertAt,
  lineAt,
  markdownToPlain,
  parseInline,
  parseMarkdown,
} from './markdown';

describe('parseInline', () => {
  it('finds bold, italic and links', () => {
    expect(parseInline('a **b** _c_ *d* see https://x.com/p.')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'text', text: 'b', bold: true },
      { kind: 'text', text: ' ' },
      { kind: 'text', text: 'c', italic: true },
      { kind: 'text', text: ' ' },
      { kind: 'text', text: 'd', italic: true },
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
    expect(parseInline('2 * 3 * 4')).toEqual([{ kind: 'text', text: '2 * 3 * 4' }]);
    expect(parseInline('my_file_name.txt')).toEqual([{ kind: 'text', text: 'my_file_name.txt' }]);
  });
  it('reads strikethrough, inline code and nested marks (KD-11)', () => {
    expect(parseInline('~~old~~ `a*b*` **bold _both_**')).toEqual([
      { kind: 'text', text: 'old', strike: true },
      { kind: 'text', text: ' ' },
      { kind: 'code', text: 'a*b*' },
      { kind: 'text', text: ' ' },
      { kind: 'text', text: 'bold ', bold: true },
      { kind: 'text', text: 'both', bold: true, italic: true },
    ]);
  });
  it('reads [text](url) links, only for web and mail addresses', () => {
    expect(parseInline('[Docs](https://d.io/x) [mail](mailto:a@b.c) [bad](javascript:x)')).toEqual([
      { kind: 'link', text: 'Docs', url: 'https://d.io/x' },
      { kind: 'text', text: ' ' },
      { kind: 'link', text: 'mail', url: 'mailto:a@b.c' },
      { kind: 'text', text: ' [bad](javascript:x)' },
    ]);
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
    expect(markdownToPlain('- [x] a\n  - [ ] b\n> q\n```\nx *y*\n```')).toBe(
      '☑ a\n  ☐ b\nq\nx *y*',
    );
  });
  it('reads heading levels 1 to 4; deeper ones show as 4 (KD-11)', () => {
    const blocks = parseMarkdown(
      '# One\n## Two\n### Three\n#### Four\n###### Six\n#hashtag\n# C# ##',
    );
    expect(blocks.map((b) => (b.kind === 'heading' ? b.level : b.kind))).toEqual([
      1,
      2,
      3,
      4,
      4,
      'paragraph',
      1,
    ]);
    expect(blocks[6]).toMatchObject({ inlines: [{ kind: 'text', text: 'C#' }] });
  });
  it('reads GitHub-style blocks: tasks, nesting, quotes, code and rules', () => {
    const blocks = parseMarkdown(
      '- [ ] open\n- [X] done\n  - inner\n      1. deep\n> quote\n```js\n# not a heading\n```\n---\nend',
    );
    expect(blocks).toEqual([
      { kind: 'task', depth: 0, checked: false, inlines: [{ kind: 'text', text: 'open' }] },
      { kind: 'task', depth: 0, checked: true, inlines: [{ kind: 'text', text: 'done' }] },
      { kind: 'bullet', depth: 1, inlines: [{ kind: 'text', text: 'inner' }] },
      { kind: 'numbered', depth: 3, number: 1, inlines: [{ kind: 'text', text: 'deep' }] },
      { kind: 'quote', inlines: [{ kind: 'text', text: 'quote' }] },
      { kind: 'code', text: '# not a heading' },
      { kind: 'rule' },
      { kind: 'paragraph', inlines: [{ kind: 'text', text: 'end' }] },
    ]);
  });
  it('runs an unclosed code block to the end', () => {
    expect(parseMarkdown('```\na\nb')).toEqual([{ kind: 'code', text: 'a\nb' }]);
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
    const r = applyFormat('one\ntwo', { start: 5, end: 5 }, 'h1');
    expect(r.text).toBe('one\n# two');
    expect(r.selection).toEqual({ start: 7, end: 7 });
    expect(applyFormat(r.text, r.selection, 'h1').text).toBe('one\ntwo');
  });
  it('switches between heading levels and from a list to a heading (KD-11)', () => {
    const h3 = applyFormat('# Plan', { start: 3, end: 3 }, 'h3');
    expect(h3).toEqual({ text: '### Plan', selection: { start: 5, end: 5 } });
    expect(applyFormat('- [ ] task', { start: 8, end: 8 }, 'h2').text).toBe('## task');
    expect(headingLevelOf('#### Four')).toBe(4);
    expect(headingLevelOf('###### Six')).toBe(4);
    expect(headingLevelOf('#tag')).toBe(0);
    expect(lineAt('a\n## b\nc', 4)).toBe('## b');
  });
  it('inserts pasted text in place of the selection', () => {
    expect(insertAt('abcd', { start: 1, end: 3 }, '**x**')).toEqual({
      text: 'a**x**d',
      selection: { start: 6, end: 6 },
    });
  });
  it('finds the smallest replacement between two texts', () => {
    expect(diffText('buy milk', 'buy **milk**')).toEqual({ start: 4, end: 8, insert: '**milk**' });
    expect(diffText('a\nb', '- a\n- b')).toEqual({ start: 0, end: 2, insert: '- a\n- ' });
    expect(diffText('same', 'same')).toEqual({ start: 4, end: 4, insert: '' });
    expect(diffText('abc', 'ac')).toEqual({ start: 1, end: 2, insert: '' });
  });
  it('clamps a selection past the end', () => {
    expect(applyFormat('a', { start: 5, end: 9 }, 'bold').text).toBe('a****');
  });
});
