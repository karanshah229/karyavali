/**
 * Rich text paste into the notes (KD-8): turns the HTML a browser puts on the clipboard (web pages,
 * Google Docs, Word, GitHub) into the notes' markdown (see markdown.ts). No DOM and no library: a
 * small tolerant HTML reader, so it runs the same in tests, browsers and phones.
 *
 * Kept: headings (h5/h6 as level 4), bold, italic, strikethrough, inline code, links (web and mail
 * addresses only), bulleted / numbered / task lists with nesting, quotes, code blocks, rules, and
 * tables as GitHub-style pipe tables. Dropped: images, colours, fonts, underline.
 * Returns null when the HTML carries no formatting, so the browser pastes its plain text as usual.
 */

type El = { tag: string; attrs: Record<string, string>; children: Node[] };
type Node = El | string;

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);
/** Their content is never text of the page. */
const SKIP = new Set(['script', 'style', 'title', 'head', 'template', 'xml', 'noscript', 'svg']);
const CLOSES_P = new Set([
  'p',
  'div',
  'ul',
  'ol',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'blockquote',
  'pre',
  'hr',
  'section',
]);

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  rupee: '₹',
  times: '×',
  deg: '°',
  rarr: '→',
  larr: '←',
  shy: '',
  zwj: '',
  zwnj: '',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return whole;
      return n === 0xa0 ? ' ' : String.fromCodePoint(n);
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

const TOKEN_RE =
  /<!--[\s\S]*?-->|<![^>]*>|<\?[^>]*>|<\/([a-zA-Z][\w:-]*)[^>]*>|<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of raw.matchAll(ATTR_RE)) {
    attrs[(m[1] as string).toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

/** Reads HTML into a tree, closing what browsers close by themselves (li, p, td, tr). */
export function parseHtml(html: string): El {
  let source = html;
  const start = source.indexOf('<!--StartFragment-->');
  const end = source.indexOf('<!--EndFragment-->');
  if (start !== -1 && end > start) source = source.slice(start + 20, end);
  const root: El = { tag: '#root', attrs: {}, children: [] };
  const stack: El[] = [root];
  const top = () => stack[stack.length - 1] as El;
  const closeTo = (tag: string, stopAt: readonly string[] = []) => {
    for (let i = stack.length - 1; i > 0; i -= 1) {
      const t = (stack[i] as El).tag;
      if (t === tag) {
        stack.length = i;
        return;
      }
      if (stopAt.includes(t)) return;
    }
  };
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(source))) {
    if (m.index > last) top().children.push(decodeEntities(source.slice(last, m.index)));
    last = m.index + m[0].length;
    if (m[1]) {
      closeTo(m[1].toLowerCase());
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      const rawAttrs = m[3] ?? '';
      if (SKIP.has(tag)) {
        const close = source.toLowerCase().indexOf(`</${tag}`, last);
        const after =
          close === -1 ? source.length : source.indexOf('>', close) + 1 || source.length;
        last = after;
        TOKEN_RE.lastIndex = after;
        continue;
      }
      if (CLOSES_P.has(tag)) closeTo('p', ['div', 'li', 'td', 'th', 'blockquote']);
      if (tag === 'li') closeTo('li', ['ul', 'ol']);
      if (tag === 'td' || tag === 'th') {
        closeTo('td', ['tr', 'table']);
        closeTo('th', ['tr', 'table']);
      }
      if (tag === 'tr') closeTo('tr', ['table']);
      const el: El = { tag, attrs: parseAttrs(rawAttrs), children: [] };
      top().children.push(el);
      if (!VOID.has(tag) && !/\/\s*$/.test(rawAttrs)) stack.push(el);
    }
  }
  if (last < source.length) top().children.push(decodeEntities(source.slice(last)));
  return root;
}

// ---------- styles ----------

type Style = Record<string, string>;

function styleOf(el: El): Style {
  const out: Style = {};
  for (const part of (el.attrs.style ?? '').split(';')) {
    const i = part.indexOf(':');
    if (i > 0)
      out[part.slice(0, i).trim().toLowerCase()] = part
        .slice(i + 1)
        .trim()
        .toLowerCase();
  }
  return out;
}

type Marks = { bold: boolean; italic: boolean; strike: boolean; code: boolean };

function marksFor(el: El, style: Style, inherited: Marks): Marks {
  const next = { ...inherited };
  const t = el.tag;
  if (t === 'b' || t === 'strong') next.bold = true;
  if (t === 'i' || t === 'em' || t === 'cite' || t === 'dfn') next.italic = true;
  if (t === 's' || t === 'del' || t === 'strike') next.strike = true;
  if (t === 'code' || t === 'kbd' || t === 'samp' || t === 'tt') next.code = true;
  const weight = style['font-weight'];
  if (weight) {
    if (weight === 'bold' || weight === 'bolder' || Number(weight) >= 600) next.bold = true;
    else if (weight === 'normal' || weight === 'lighter' || Number(weight) < 600) next.bold = false;
  }
  const fontStyle = style['font-style'];
  if (fontStyle === 'italic' || fontStyle === 'oblique') next.italic = true;
  else if (fontStyle === 'normal') next.italic = false;
  const deco = style['text-decoration'] ?? style['text-decoration-line'];
  if (deco?.includes('line-through')) next.strike = true;
  return next;
}

// ---------- writing markdown ----------

type Run = Marks & { text: string; href: string | null };

function safeHref(raw: string | undefined): string | null {
  const url = raw?.trim() ?? '';
  return /^(https?:\/\/|mailto:)\S+$/i.test(url) ? url : null;
}

function wrapMarks(text: string, marks: Marks): string {
  const core = text.trim();
  if (!core) return text;
  const lead = text.slice(0, text.length - text.trimStart().length);
  const trail = text.slice(text.trimEnd().length);
  let s = core;
  if (marks.code && !core.includes('`')) s = `\`${s}\``;
  if (marks.strike) s = `~~${s}~~`;
  if (marks.italic) s = `_${s}_`;
  if (marks.bold) s = `**${s}**`;
  return lead + s + trail;
}

const sameMarks = (a: Marks, b: Marks) =>
  a.bold === b.bold && a.italic === b.italic && a.strike === b.strike && a.code === b.code;

function serializeRuns(runs: readonly Run[]): string {
  // Neighbouring runs with the same marks and link become one.
  const merged: Run[] = [];
  for (const run of runs) {
    const prev = merged[merged.length - 1];
    if (prev && prev.href === run.href && sameMarks(prev, run))
      merged[merged.length - 1] = { ...prev, text: prev.text + run.text };
    else merged.push({ ...run });
  }
  let out = '';
  for (let i = 0; i < merged.length;) {
    const run = merged[i] as Run;
    if (!run.href) {
      out += wrapMarks(run.text, run);
      i += 1;
      continue;
    }
    let j = i;
    let label = '';
    while (j < merged.length && (merged[j] as Run).href === run.href) {
      label += (merged[j] as Run).text;
      j += 1;
    }
    const core = label.trim();
    const lead = label.slice(0, label.length - label.trimStart().length);
    const trail = label.slice(label.trimEnd().length);
    const bare = run.href.replace(/^mailto:/i, '').replace(/\/$/, '');
    let link: string;
    if (!core) link = '';
    else if (core === run.href || core.replace(/\/$/, '') === bare) link = run.href;
    else
      link = `[${core.replace(/\[/g, '(').replace(/\]/g, ')')}](${run.href.replace(/\)/g, '%29').replace(/\s/g, '%20')})`;
    // A link takes the marks its whole label shares.
    const shared: Marks = {
      bold: merged.slice(i, j).every((r) => r.bold),
      italic: merged.slice(i, j).every((r) => r.italic),
      strike: merged.slice(i, j).every((r) => r.strike),
      code: false,
    };
    out += lead + (link ? wrapMarks(link, shared) : '') + trail;
    i = j;
  }
  return out;
}

class Writer {
  lines: string[] = [];
  runs: Run[] = [];
  prefix = '';
  quote = 0;
  /** Something only HTML could say was written (a mark, a heading, a list…). */
  formatted = false;

  text(text: string, marks: Marks, href: string | null) {
    if (!text) return;
    if (href || marks.bold || marks.italic || marks.strike || marks.code) {
      if (text.trim()) this.formatted = true;
    }
    this.runs.push({ ...marks, text, href });
  }

  /** Ends the current line (nothing is written for an empty one). */
  flush() {
    const body = serializeRuns(this.runs)
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (body) this.push(this.prefix + body);
    this.runs = [];
    this.prefix = '';
  }

  /** Ends the current line if it has text; an empty line keeps its list marker or heading. */
  breakLine() {
    if (this.runs.some((r) => r.text.trim())) this.flush();
  }

  push(line: string) {
    this.lines.push((this.quote > 0 ? '> ' : '') + line);
  }

  blank() {
    this.flush();
    if (this.lines.length > 0 && this.lines[this.lines.length - 1] !== '') this.lines.push('');
  }

  result(): string {
    this.flush();
    const out: string[] = [];
    for (const line of this.lines) {
      const clean = line.replace(/\s+$/, '');
      if (clean === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
      out.push(clean);
    }
    while (out[out.length - 1] === '') out.pop();
    return out.join('\n');
  }
}

type Ctx = { marks: Marks; href: string | null; lists: { ordered: boolean; n: number }[] };

const HEADINGS: Record<string, number> = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 4, h6: 4 };
const BLOCKS = new Set([
  'p',
  'div',
  'section',
  'article',
  'header',
  'footer',
  'main',
  'aside',
  'nav',
  'figure',
  'figcaption',
  'address',
  'dl',
  'dt',
  'dd',
  'center',
  'details',
  'summary',
  'form',
  'fieldset',
]);

function textOf(node: Node): string {
  if (typeof node === 'string') return node;
  if (node.tag === 'br') return '\n';
  return node.children.map(textOf).join('');
}

function find(el: El, test: (e: El) => boolean): El | null {
  for (const child of el.children) {
    if (typeof child === 'string') continue;
    if (test(child)) return child;
    const inner = find(child, test);
    if (inner) return inner;
  }
  return null;
}

/** Word marks list paragraphs with `mso-list: l0 level2 lfo1` and a hidden marker span. */
function wordList(el: El, style: Style): { depth: number; marker: string } | null {
  const list = style['mso-list'];
  if (!list || list === 'ignore') return null;
  const level = Number(/level(\d+)/.exec(list)?.[1] ?? 1);
  const ignore = find(el, (e) => styleOf(e)['mso-list'] === 'ignore');
  const marker = ignore ? textOf(ignore).replace(/\s+/g, '') : '';
  return { depth: Math.min(3, Math.max(0, level - 1)), marker };
}

function writeTable(table: El, w: Writer, ctx: Ctx) {
  const rows: string[][] = [];
  const collect = (el: El) => {
    for (const child of el.children) {
      if (typeof child === 'string') continue;
      if (child.tag === 'tr') {
        const cells: string[] = [];
        for (const cell of child.children) {
          if (typeof cell === 'string' || (cell.tag !== 'td' && cell.tag !== 'th')) continue;
          const inner = new Writer();
          walkChildren(cell, inner, { ...ctx, lists: [] });
          if (inner.formatted) w.formatted = true;
          cells.push(inner.result().replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim());
        }
        if (cells.length > 0) rows.push(cells);
      } else if (child.tag !== 'table') collect(child);
    }
  };
  collect(table);
  if (rows.length === 0) return;
  const width = Math.max(...rows.map((r) => r.length));
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  w.flush();
  w.formatted = true;
  w.push(line(rows[0] as string[]));
  w.push(line(Array.from({ length: width }, () => '---')));
  for (const row of rows.slice(1)) w.push(line(row));
  w.blank();
}

function walkChildren(el: El, w: Writer, ctx: Ctx) {
  for (const child of el.children) walk(child, w, ctx);
}

function walk(node: Node, w: Writer, ctx: Ctx) {
  if (typeof node === 'string') {
    w.text(node.replace(/\s+/g, ' '), ctx.marks, ctx.href);
    return;
  }
  const t = node.tag;
  const style = styleOf(node);
  if (style.display === 'none' || style['mso-list'] === 'ignore') return;
  const inner: Ctx = { ...ctx, marks: marksFor(node, style, ctx.marks) };

  if (t === 'br') {
    if (w.runs.some((r) => r.text.trim())) w.flush();
    else w.blank();
    return;
  }
  if (t === 'img' || t === 'input' || t === 'button' || t === 'select' || t === 'textarea') return;
  if (t === 'a') {
    const href = safeHref(node.attrs.href);
    walkChildren(node, w, { ...inner, href: href ?? ctx.href });
    return;
  }
  if (t in HEADINGS) {
    w.flush();
    w.formatted = true;
    w.prefix = `${'#'.repeat(HEADINGS[t] as number)} `;
    // A heading is bold already: drop the marks pages add on top.
    walkChildren(node, w, { ...inner, marks: { ...inner.marks, bold: false } });
    w.flush();
    return;
  }
  if (t === 'ul' || t === 'ol') {
    w.flush();
    const start = Number(node.attrs.start ?? 1);
    walkChildren(node, w, {
      ...inner,
      lists: [...ctx.lists, { ordered: t === 'ol', n: Number.isFinite(start) ? start : 1 }],
    });
    w.flush();
    if (ctx.lists.length === 0 && !style['margin-bottom']?.startsWith('0')) w.blank();
    return;
  }
  if (t === 'li') {
    w.flush();
    w.formatted = true;
    const list = ctx.lists[ctx.lists.length - 1] ?? { ordered: false, n: 1 };
    // Google Docs writes nesting as aria-level on flat lists.
    const ariaLevel = Number(node.attrs['aria-level']);
    const depth = Math.min(
      3,
      Number.isFinite(ariaLevel) && ariaLevel > 0
        ? ariaLevel - 1
        : Math.max(0, ctx.lists.length - 1),
    );
    const box =
      node.attrs.role === 'checkbox'
        ? node.attrs['aria-checked'] === 'true'
        : (() => {
            const input = find(
              node,
              (e) => e.tag === 'input' && (e.attrs.type ?? '').toLowerCase() === 'checkbox',
            );
            return input ? 'checked' in input.attrs : null;
          })();
    let marker = list.ordered ? `${list.n}. ` : '- ';
    if (list.ordered) list.n += 1;
    if (box !== null) marker = `- [${box ? 'x' : ' '}] `;
    w.prefix = '  '.repeat(depth) + marker;
    walkChildren(node, w, inner);
    w.flush();
    return;
  }
  if (t === 'blockquote') {
    w.flush();
    w.formatted = true;
    w.quote += 1;
    walkChildren(node, w, inner);
    w.flush();
    w.quote -= 1;
    w.blank();
    return;
  }
  if (t === 'pre') {
    w.flush();
    w.formatted = true;
    const body = textOf(node)
      .replace(/\r\n?/g, '\n')
      .replace(/^\n+|\s+$/g, '');
    w.push('```');
    for (const line of body.split('\n')) w.push(line);
    w.push('```');
    return;
  }
  if (t === 'hr') {
    w.flush();
    w.formatted = true;
    w.push('---');
    return;
  }
  if (t === 'table') {
    writeTable(node, w, inner);
    return;
  }
  if (t === 'p' || BLOCKS.has(t)) {
    const word = t === 'p' ? wordList(node, style) : null;
    // A paragraph inside a list item continues the item (Google Docs: <li><p>…</p></li>).
    w.breakLine();
    if (word) {
      w.formatted = true;
      const n = /^(\d+)[.)]/.exec(word.marker)?.[1];
      w.prefix = '  '.repeat(word.depth) + (n ? `${n}. ` : '- ');
    }
    walkChildren(node, w, inner);
    // Paragraphs are apart unless the page set no space after them (Google Docs).
    const tight =
      word !== null ||
      ctx.lists.length > 0 ||
      /^0/.test(style['margin-bottom'] ?? '') ||
      /^0(\S*)\s+\S+\s+0/.test(style.margin ?? '') ||
      style.margin === '0' ||
      style.margin === '0px';
    if (t === 'p' && !tight) w.blank();
    else w.flush();
    return;
  }
  walkChildren(node, w, inner);
}

/** Markdown for pasted HTML, or null when it has no formatting worth keeping. */
export function htmlToMarkdown(html: string): string | null {
  if (!html || !/<[a-z]/i.test(html)) return null;
  const root = parseHtml(html);
  const w = new Writer();
  walk(root, w, {
    marks: { bold: false, italic: false, strike: false, code: false },
    href: null,
    lists: [],
  });
  const out = w.result();
  return w.formatted && out.trim() ? out : null;
}
