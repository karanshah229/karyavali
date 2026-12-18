import { decodeEntities, htmlToMarkdown } from './html-to-markdown';
import { parseMarkdown } from './markdown';

describe('htmlToMarkdown (KD-8 rich text paste)', () => {
  it('keeps headings, bold, italic, strikethrough and code from a web page', () => {
    const html =
      '<h1>Trip</h1><h2>Plan</h2><h5>Small</h5>' +
      '<p>Buy <strong>milk</strong> and <em>bread</em>, not <del>cake</del>. Run <code>npm ci</code>.</p>';
    expect(htmlToMarkdown(html)).toBe(
      '# Trip\n## Plan\n#### Small\nBuy **milk** and _bread_, not ~~cake~~. Run `npm ci`.',
    );
  });

  it('writes nested bulleted, numbered and task lists', () => {
    const html =
      '<ul><li>One<ul><li>Inner</li></ul></li><li>Two</li></ul>' +
      '<ol start="3"><li>Third</li><li>Fourth</li></ol>' +
      '<ul><li><input type="checkbox" checked disabled> Done</li><li><input type="checkbox"> Open</li></ul>';
    expect(htmlToMarkdown(html)).toBe(
      '- One\n  - Inner\n- Two\n\n3. Third\n4. Fourth\n\n- [x] Done\n- [ ] Open',
    );
  });

  it('keeps web and mail links and drops unsafe ones', () => {
    expect(
      htmlToMarkdown(
        '<p>See <a href="https://example.com/a">the page</a>, ' +
          '<a href="https://x.org">https://x.org</a>, <a href="javascript:alert(1)">this</a> ' +
          'and <a href="/relative">that</a>.</p>',
      ),
    ).toBe('See [the page](https://example.com/a), https://x.org, this and that.');
  });

  it('reads Google Docs: a normal-weight wrapper, styled spans, flat lists with aria-level, checklists', () => {
    const html =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">' +
      '<p dir="ltr" style="margin-top:0pt;margin-bottom:0pt;"><span style="font-weight:700;">Bold</span>' +
      '<span style="font-weight:400;"> then </span><span style="font-style:italic;">italic</span>' +
      '<span style="text-decoration:line-through;"> gone</span></p>' +
      '<p dir="ltr" style="margin-top:0pt;margin-bottom:0pt;"><span>Second line</span></p>' +
      '<ul><li dir="ltr" aria-level="1"><p dir="ltr" style="margin-bottom:0pt;"><span>Top</span></p></li>' +
      '<li dir="ltr" aria-level="2"><p dir="ltr"><span>Child</span></p></li></ul>' +
      '<ul><li role="checkbox" aria-checked="true"><p><span>Packed</span></p></li>' +
      '<li role="checkbox" aria-checked="false"><p><span>Tickets</span></p></li></ul></b>';
    expect(htmlToMarkdown(html)).toBe(
      '**Bold** then _italic_ ~~gone~~\nSecond line\n- Top\n  - Child\n\n- [x] Packed\n- [ ] Tickets',
    );
  });

  it('reads Word: the clipboard fragment, list paragraphs and their hidden markers', () => {
    const html =
      'Version:0.9\r\n<html><head><style>p.MsoNormal{margin:0}</style></head><body>' +
      '<!--StartFragment--><p class=MsoNormal><b>Agenda</b><o:p></o:p></p>' +
      "<p class=MsoListParagraphCxSpFirst style='text-indent:-18pt;mso-list:l0 level1 lfo1'>" +
      "<![if !supportLists]><span style='mso-list:Ignore'>·<span style='font:7.0pt \"Times New Roman\"'>&nbsp;&nbsp; </span></span><![endif]>Budget<o:p></o:p></p>" +
      "<p class=MsoListParagraphCxSpLast style='mso-list:l0 level2 lfo1'>" +
      "<span style='mso-list:Ignore'>o<span>&nbsp; </span></span>Rent</p>" +
      "<p class=MsoListParagraph style='mso-list:l1 level1 lfo2'><span style='mso-list:Ignore'>1.<span> </span></span>First</p>" +
      '<!--EndFragment--></body></html>';
    expect(htmlToMarkdown(html)).toBe('**Agenda**\n\n- Budget\n  - Rent\n1. First');
  });

  it('turns quotes, code blocks, rules and tables into their markdown', () => {
    const html =
      '<blockquote><p>Quoted <b>text</b></p></blockquote>' +
      '<pre><code>const a = 1;\n  return a;</code></pre><hr>' +
      '<table><tr><th>Item</th><th>Cost</th></tr><tr><td>Tea</td><td>₹20 | hot</td></tr></table>';
    expect(htmlToMarkdown(html)).toBe(
      '> Quoted **text**\n\n```\nconst a = 1;\n  return a;\n```\n---\n' +
        '| Item | Cost |\n| --- | --- |\n| Tea | ₹20 \\| hot |',
    );
  });

  it('returns null for HTML without formatting, so the plain text is pasted', () => {
    expect(htmlToMarkdown('<div><span style="color:red">just text</span></div>')).toBeNull();
    expect(htmlToMarkdown('plain words')).toBeNull();
    expect(htmlToMarkdown('<b style="font-weight:normal"><p>Docs plain</p></b>')).toBeNull();
    expect(htmlToMarkdown('')).toBeNull();
  });

  it('ignores scripts, styles, images and hidden parts', () => {
    expect(
      htmlToMarkdown(
        '<style>b{}</style><script>alert("<b>x</b>")</script><p><img src="a.png" alt="x"><b>Kept</b>' +
          '<span style="display:none">hidden</span></p>',
      ),
    ).toBe('**Kept**');
  });

  it('puts spaces outside the marks and joins neighbouring runs', () => {
    expect(htmlToMarkdown('<p><b>one </b><b>two</b> <i> three</i></p>')).toBe(
      '**one two**  _three_'.replace('  ', ' '),
    );
  });

  it('gives markdown the notes renderer reads back', () => {
    const md = htmlToMarkdown(
      '<h3>Title</h3><ul><li><b><a href="https://a.io">Link</a></b> and <i><b>both</b></i></li></ul>',
    ) as string;
    expect(md).toBe('### Title\n- **[Link](https://a.io)** and **_both_**');
    const blocks = parseMarkdown(md);
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 3 });
    expect(blocks[1]).toMatchObject({
      kind: 'bullet',
      inlines: [
        { kind: 'link', text: 'Link', url: 'https://a.io', bold: true },
        { kind: 'text', text: ' and ' },
        { kind: 'text', text: 'both', bold: true, italic: true },
      ],
    });
  });

  it('decodes named and numeric entities', () => {
    expect(decodeEntities('a&nbsp;&amp;&lt;b&gt; &#8377; &#x1F600; &unknown;')).toBe(
      'a &<b> ₹ 😀 &unknown;',
    );
  });
});
