import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * A row tap with the keyboard open must act at once (one tap dismisses the keyboard and acts).
 * React Native's default (`keyboardShouldPersistTaps="never"`) swallows the first tap, so every
 * scrollable that sits below a text field (screens with an input or the search / filter / sort
 * bar, every sheet, the project views under the bar) must set the prop.
 */

const SRC = join(__dirname, '..');
const SCROLLABLE =
  /(?<![\w.])<(Animated\.ScrollView|Animated\.FlatList|Animated\.SectionList|ScrollView|FlatList|SectionList|KeyboardAwareScrollView)\b/g;
const HAS_INPUT = /TextInput|<Input\b|SearchFilterBar/;
/** Rendered under the J3 search / filter / sort bar (project-screen.tsx). */
const UNDER_BAR = [
  'features/board/components/board-view.tsx',
  'features/board/components/list-view.tsx',
  'features/board/components/calendar-view.tsx',
  'features/board/components/table-parts.tsx',
  'features/board/components/status-strip.tsx',
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith('.tsx') && !path.endsWith('.test.tsx') ? [path] : [];
  });
}

/** The opening tag starting at `start` (up to its `>`, skipping `{…}` and a `<Generic>`). */
function openingTag(src: string, start: number): string {
  let depth = 0;
  let angle = 0;
  for (let i = start + 1; i < src.length; i += 1) {
    const c = src[i];
    if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (depth === 0 && c === '<') angle += 1;
    else if (depth === 0 && c === '>' && src[i - 1] !== '=') {
      if (angle > 0) angle -= 1;
      else return src.slice(start, i + 1);
    }
  }
  return src.slice(start);
}

/** Scrollables that need the prop but lack it, as "file:tag". */
function missingKeyboardTaps(): string[] {
  const out: string[] = [];
  for (const path of files(SRC)) {
    const rel = relative(SRC, path).replace(/\\/g, '/');
    const src = readFileSync(path, 'utf8');
    const needs = HAS_INPUT.test(src) || /sheet/i.test(rel) || UNDER_BAR.includes(rel);
    if (!needs) continue;
    for (const m of src.matchAll(SCROLLABLE)) {
      if (!openingTag(src, m.index).includes('keyboardShouldPersistTaps')) {
        out.push(`${rel}:${src.slice(0, m.index).split('\n').length}`);
      }
    }
  }
  return out;
}

it('lets one tap act while the keyboard is open', () => {
  expect(missingKeyboardTaps()).toEqual([]);
});
