/**
 * `npm run i18n:check` (part of `npm run check`): translation coverage of every string module.
 *
 * Fails on errors: a translated key that English does not have (renamed or removed), a missing or
 * unknown `{placeholder}`, a string where English has an object (or the other way round).
 * Reports, without failing: keys not translated yet per language, and modules that are still
 * plain English objects (not `defineStrings`). `I18N_VERBOSE=1` lists every missing key.
 * How to fix what it reports: .ai/engineering/i18n.md.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import { placeholdersOf } from '@karyavali/shared';

import { catalogInfo, TRANSLATED_LOCALES } from './catalog';

const SRC = path.resolve(__dirname, '..');
const TRANSLATION_FILE = /\.(hi|fr|de)\.ts$/;

function stringModules(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) stringModules(full, out);
    else if (/(^|-)strings\.ts$/.test(entry.name) && !TRANSLATION_FILE.test(entry.name))
      out.push(full);
  }
  return out;
}

type Leaf = { key: string; value: string };

function leaves(value: unknown, prefix = ''): Leaf[] {
  if (typeof value === 'string') return [{ key: prefix, value }];
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

function lookup(value: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((v, k) => {
    if (!v || typeof v !== 'object') return undefined;
    return (v as Record<string, unknown>)[k];
  }, value);
}

type Row = { module: string; total: number; missing: Record<string, string[]>; plain: boolean };

function audit(): { rows: Row[]; errors: string[] } {
  const rows: Row[] = [];
  const errors: string[] = [];
  const files = [path.join(SRC, 'i18n', 'index.ts'), ...stringModules(SRC)];
  const seen = new Set<unknown>();
  for (const file of files) {
    const rel = path.relative(SRC, file).replace(/\\/g, '/');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- modules found at run time
    const mod = require(file) as Record<string, unknown>;
    for (const [name, value] of Object.entries(mod)) {
      if (!value || typeof value !== 'object' || seen.has(value)) continue;
      seen.add(value); // the same table exported under two names counts once
      const info = catalogInfo(value);
      // i18n/index.ts also exports language lists; only its catalogue (S) holds UI strings.
      if (!info && rel === 'i18n/index.ts') continue;
      const en = info ? info.en : value;
      const enLeaves = leaves(en).filter((l) => l.value !== '');
      if (enLeaves.length === 0) continue;
      const label = `${rel} ${name}`;
      const row: Row = { module: label, total: enLeaves.length, missing: {}, plain: !info };
      for (const locale of TRANSLATED_LOCALES) {
        const tr = info?.translations[locale];
        row.missing[locale] = enLeaves
          .filter((l) => typeof lookup(tr, l.key) !== 'string')
          .map((l) => l.key);
        if (!tr) continue;
        const enKeys = new Set(leaves(en).map((l) => l.key));
        for (const t of leaves(tr)) {
          if (!enKeys.has(t.key)) {
            errors.push(`${label} ${locale}: "${t.key}" is not an English key`);
            continue;
          }
          const want = placeholdersOf(String(lookup(en, t.key)));
          const got = placeholdersOf(t.value);
          // `{n}` may appear in a plural "one" form even when English spells out "1".
          const unknown = got.filter((p) => !want.includes(p) && p !== 'n');
          const lost = want.filter((p) => !got.includes(p) && p !== 'n');
          if (unknown.length || lost.length)
            errors.push(
              `${label} ${locale}: "${t.key}" placeholders ${JSON.stringify(got)}, English ${JSON.stringify(want)}`,
            );
        }
      }
      rows.push(row);
    }
  }
  return { rows, errors };
}

describe('i18n coverage', () => {
  it('translations match English keys and placeholders', () => {
    const { rows, errors } = audit();
    const verbose = process.env.I18N_VERBOSE === '1';
    const total = rows.reduce((n, r) => n + r.total, 0);
    const lines = [`i18n: ${rows.length} string tables, ${total} English strings`];
    for (const locale of TRANSLATED_LOCALES) {
      const missing = rows.reduce((n, r) => n + (r.missing[locale]?.length ?? 0), 0);
      lines.push(`  ${locale}: ${total - missing}/${total} translated, ${missing} missing`);
    }
    lines.push('  per table (missing hi/fr/de of total; * = plain English object):');
    for (const r of rows) {
      const m = TRANSLATED_LOCALES.map((l) => r.missing[l]?.length ?? 0).join('/');
      lines.push(`    ${r.plain ? '*' : ' '} ${r.module}: ${m} of ${r.total}`);
      if (verbose && !r.plain)
        for (const l of TRANSLATED_LOCALES)
          for (const key of r.missing[l] ?? []) lines.push(`        ${l} ${key}`);
    }
    process.stdout.write(`${lines.join('\n')}\n`);
    expect(errors).toEqual([]);
  });
});
