/**
 * Part of `npm run i18n:check`: screen titles set in the route layouts come from the string
 * catalogue, never from English literals (the My Tasks, Projects and Search headers stayed in
 * English after a language change, D16).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

const APP = path.resolve(__dirname, '..', 'app');
const LITERAL_TITLE = /(tabRootOptions\(\s*|title:\s*)['"`]/;

function layouts(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) layouts(full, out);
    else if (/\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('route titles (D16)', () => {
  it('uses translated strings for every screen title', () => {
    const offenders = layouts(APP).flatMap((file) =>
      fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => LITERAL_TITLE.test(line))
        .map(({ line, i }) => `${path.relative(APP, file)}:${i + 1}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
