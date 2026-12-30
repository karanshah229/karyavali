import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import ts from 'typescript';

/**
 * Design guardrails (audit KD-10.14, design-tokens.md §5, §6, §7.1). Fails when code goes back
 * to what the KD-10 sweep removed:
 *
 * - **Raw radii.** Only `rounded-badge` 6, `rounded-control` 12, `rounded-group` 16 and
 *   `rounded-pill` (or `rounded-full`). Not the Tailwind sizes (`rounded-sm/md/lg/xl/2xl/3xl`,
 *   which no longer say what they shape), bare `rounded` (4) or arbitrary `rounded-[10px]`.
 * - **Off-scale icons.** `<Icon size>` is a name (`sm` 16, `md` 20, `lg` 24). A number literal is
 *   only allowed for the designed 28 (FAB); sizes computed from another value are not checked.
 * - **Hand-drawn row separators** in `src/features`: a class string with `border-t` / `border-b`
 *   and `border-border`. Rows in a group get the inset hairline from `ListSection` / `ListRow`,
 *   `GroupItem` or `RowHairline` instead.
 *
 * Only string literals (class names) and JSX attributes are read, never comments. A genuine
 * exception goes in `ALLOW` with the reason.
 */

const SRC = join(__dirname, '..');
const SCANNED = ['app', 'components', 'features'];

type Rule = 'radius' | 'icon' | 'separator';
type Allow = { file: string; rule: Rule; match: string; why: string };

const ALLOW: Allow[] = [
  {
    file: 'features/tasks/components/comments/composer.tsx',
    rule: 'radius',
    match: 'rounded-3xl',
    why: 'the comment composer stays a 24 pill (chat convention, design-tokens §6)',
  },
  {
    file: 'components/ui/fab.tsx',
    rule: 'icon',
    match: '28',
    why: 'the FAB icon is 28 (design-tokens §5)',
  },
  {
    file: 'features/board/components/table-parts.tsx',
    rule: 'separator',
    match: 'border-b border-border',
    why: 'Table grid lines: a full-bleed canvas, not a group (O1)',
  },
  {
    file: 'features/board/components/status-strip.tsx',
    rule: 'separator',
    match: 'border-b border-border',
    why: 'the baseline under the Board / Swimlanes status strip (a tab strip, not a row)',
  },
  {
    file: 'features/board/components/calendar-view.tsx',
    rule: 'separator',
    match: 'border-t border-border',
    why: 'the line between the month grid and the agenda (two panes)',
  },
  {
    file: 'features/members/components/people-picker.tsx',
    rule: 'separator',
    match: 'border-t border-border',
    why: 'the edge of the bars that stay below the scrolling list ("Also add", role)',
  },
  {
    file: 'features/tasks/components/comments/composer.tsx',
    rule: 'separator',
    match: 'border-',
    why: 'the edge of the composer bar and of the mention list above it',
  },
  {
    file: 'features/tasks/components/description-editor.tsx',
    rule: 'separator',
    match: 'border-b border-border',
    why: 'the edge under the formatting toolbar',
  },
  {
    file: 'features/tasks/components/option-menu.tsx',
    rule: 'separator',
    match: 'border-t border-border',
    why: 'the line above a menu section (design-tokens §7.2 Menus), as in ActionSheet',
  },
];

const RAW_RADIUS =
  /(?:^|[\s'"`])rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee))?(?:-(?:sm|md|lg|xl|2xl|3xl)|-\[[^\]]*\])?(?=$|[\s'"`])/;
const SEPARATOR = /(?:^|\s)border-(?:t|b|y)(?:-hairline)?(?=\s|$)/;
const BORDER_COLOUR = /(?:^|\s)border-border(?=\s|$)/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) ? [path] : [];
  });
}

/** Text of string literals and template parts: where class names live. */
function stringTexts(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
    return node.text;
  return null;
}

/** Number literals an `<Icon size>` can end up with (`{18}`, `{a ? 12 : 16}`). */
function numberLiterals(expr: ts.Expression): string[] {
  if (ts.isNumericLiteral(expr)) return [expr.text];
  if (ts.isParenthesizedExpression(expr)) return numberLiterals(expr.expression);
  if (ts.isConditionalExpression(expr))
    return [...numberLiterals(expr.whenTrue), ...numberLiterals(expr.whenFalse)];
  return [];
}

type Finding = { file: string; line: number; rule: Rule; text: string };

function scan(): Finding[] {
  const out: Finding[] = [];
  for (const dir of SCANNED) {
    for (const path of files(join(SRC, dir))) {
      const file = relative(SRC, path).replace(/\\/g, '/');
      const text = readFileSync(path, 'utf8');
      const source = ts.createSourceFile(
        path,
        text,
        ts.ScriptTarget.Latest,
        true,
        path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
      const add = (node: ts.Node, rule: Rule, found: string) =>
        out.push({
          file,
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          rule,
          text: found,
        });
      const visit = (node: ts.Node) => {
        const str = stringTexts(node);
        if (str !== null) {
          if (RAW_RADIUS.test(str)) add(node, 'radius', str);
          if (file.startsWith('features/') && SEPARATOR.test(str) && BORDER_COLOUR.test(str))
            add(node, 'separator', str);
        }
        if (
          (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
          node.tagName.getText(source) === 'Icon'
        ) {
          for (const attr of node.attributes.properties) {
            if (!ts.isJsxAttribute(attr) || attr.name.getText(source) !== 'size') continue;
            const init = attr.initializer;
            if (init && ts.isJsxExpression(init) && init.expression)
              for (const n of numberLiterals(init.expression)) add(attr, 'icon', n);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  }
  return out;
}

function allowed(f: Finding): boolean {
  return ALLOW.some((a) => a.file === f.file && a.rule === f.rule && f.text.includes(a.match));
}

describe('design guardrails (KD-10.14)', () => {
  const findings = scan();

  it('finds class strings and icons to check (the scan works)', () => {
    // A scan that silently reads nothing would pass every rule below.
    expect(findings.filter(allowed).length).toBeGreaterThan(0);
  });

  it.each<[Rule, string]>([
    ['radius', 'raw Tailwind radii: use rounded-badge / control / group / pill'],
    ['icon', 'numeric Icon sizes: use size="sm" | "md" | "lg"'],
    ['separator', 'hand-drawn row separators: use ListSection / ListRow, GroupItem or RowHairline'],
  ])('no %s findings (%s)', (rule) => {
    const bad = findings
      .filter((f) => f.rule === rule && !allowed(f))
      .map((f) => `${f.file}:${f.line} ${JSON.stringify(f.text)}`);
    expect(bad).toEqual([]);
  });

  it('every allow-list entry is still needed', () => {
    const unused = ALLOW.filter(
      (a) =>
        !findings.some((f) => f.file === a.file && f.rule === a.rule && f.text.includes(a.match)),
    ).map((a) => `${a.file} (${a.rule})`);
    expect(unused).toEqual([]);
  });
});
