import { describe, expect, it } from 'vitest';
import {
  commentPreviewText,
  excerptOf,
  maskedSegments,
  maskMentions,
  parseMarkdown,
  stripMarkdown,
  unmaskMentions,
} from '../src';

describe('stripMarkdown (KD-29 previews)', () => {
  it('takes the syntax out of headings, marks and bullets', () => {
    expect(stripMarkdown('## Done')).toBe('Done');
    expect(stripMarkdown('**x**')).toBe('x');
    expect(stripMarkdown('- item')).toBe('item');
    expect(stripMarkdown('* item\n  - nested')).toBe('item\nnested');
    expect(stripMarkdown('- [x] ticked\n- [ ] open')).toBe('ticked\nopen');
    expect(stripMarkdown('_a_ ~~b~~ `c` *d*')).toBe('a b c d');
    expect(stripMarkdown('> quoted')).toBe('quoted');
  });

  it('keeps link text, numbers and code, drops rules and blank lines', () => {
    expect(stripMarkdown('[the PR](https://example.com/1) and www.x.org')).toBe(
      'the PR and www.x.org',
    );
    expect(stripMarkdown('1. first\n2. second')).toBe('1. first\n2. second');
    expect(stripMarkdown('```\nnpm run check\n```')).toBe('npm run check');
    expect(stripMarkdown('a\n\n---\n\nb')).toBe('a\nb');
  });

  it('leaves plain text alone', () => {
    expect(stripMarkdown('Can you check the router?')).toBe('Can you check the router?');
    expect(stripMarkdown('2 * 3 * 4 and snake_case_name')).toBe('2 * 3 * 4 and snake_case_name');
    expect(stripMarkdown('')).toBe('');
  });

  it('gives a one-line excerpt with excerptOf', () => {
    const body =
      'Claude: fixed.\n\n### What changed\n- **Comments** show markdown\n- Previews strip it';
    expect(excerptOf(stripMarkdown(body))).toBe(
      'Claude: fixed. What changed Comments show markdown Previews strip it',
    );
  });
});

describe('mention masking (KD-29)', () => {
  it('turns each person into one private-use character, repeats share it', () => {
    const { text, personIds } = maskMentions('@{amit} and @{_raj_} and @{amit}');
    expect(personIds).toEqual(['amit', '_raj_']);
    expect(text).toBe('\uE000 and \uE001 and \uE000');
    expect(unmaskMentions(text, personIds, (id) => `<${id}>`)).toBe(
      '<amit> and <_raj_> and <amit>',
    );
  });

  it('keeps ids with underscores out of the italic rule', () => {
    const { text, personIds } = maskMentions('ping @{_raj_} please');
    const [block] = parseMarkdown(text);
    expect(block).toEqual({
      kind: 'paragraph',
      inlines: [{ kind: 'text', text: 'ping \uE000 please' }],
    });
    expect(maskedSegments('ping \uE000 please', personIds)).toEqual([
      { kind: 'text', text: 'ping ' },
      { kind: 'mention', personId: '_raj_' },
      { kind: 'text', text: ' please' },
    ]);
  });

  it('a mention inside bold stays a mention', () => {
    const { text } = maskMentions('**@{amit} check**');
    expect(parseMarkdown(text)).toEqual([
      { kind: 'paragraph', inlines: [{ kind: 'text', text: '\uE000 check', bold: true }] },
    ]);
  });

  it('drops stand-ins the author typed and ignores unknown ones', () => {
    expect(maskMentions('a\uE005b').text).toBe('ab');
    expect(maskedSegments('x\uE003y', ['amit'])).toEqual([{ kind: 'text', text: 'x\uE003y' }]);
  });
});

describe('commentPreviewText', () => {
  const names = new Map([
    ['amit', 'Amit'],
    ['_raj_', 'Raj'],
  ]);
  const nameOf = (id: string) => names.get(id);

  it('strips markdown and shows mentions as names', () => {
    expect(commentPreviewText('## Done\n- asked @{amit}\n- **@{_raj_}** to check', nameOf)).toBe(
      'Done\nasked @Amit\n@Raj to check',
    );
  });

  it('can drop the at sign (screen readers) and falls back for unknown people', () => {
    expect(commentPreviewText('hi @{amit}', nameOf, { at: false })).toBe('hi Amit');
    expect(commentPreviewText('hi @{zed}', nameOf)).toBe('hi @…');
  });

  it('a name with markdown characters is not stripped', () => {
    expect(commentPreviewText('to @{x}', () => '*Star*')).toBe('to @*Star*');
  });
});
