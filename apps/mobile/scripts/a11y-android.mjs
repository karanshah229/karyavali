#!/usr/bin/env node
/**
 * Device accessibility check (adapted from lendshelf's a11y-android.mjs, using uiautomator
 * dumps instead of an in-app audit build, so it runs on the normal release APK).
 *
 *   npm run a11y:android -- --emulator             emulator (no lock)
 *   npm run a11y:android                           attached phone (takes the phone lock)
 *   npm run a11y:android -- --apk <path>           install first
 *   npm run a11y:android -- --scales 1.0           skip the 200% font pass
 *   npm run a11y:android -- --from maestro/artifacts/a11y-<time>   re-check saved dumps, no device
 *
 * Walks the screen tour (maestro/tour/steps) at font scale 1.0 and again at 2.0. After each step
 * it dumps the uiautomator hierarchy and screenshot and checks (scripts/test-tools/a11y-checks.mjs):
 * labels on every control, 48 dp touch targets, duplicate labels, clipped / unscaled / ellipsized
 * text at 200%, and (warning only) estimated text contrast. Findings matching an entry in
 * maestro/a11y-allowlist.json (each needs a "reason") are reported as allowed. A touch-target entry
 * with "hitSlop" allows only elements whose measured size plus that slop reaches 48 x 48 dp.
 * Report: maestro/artifacts/a11y-<time>/report.md and .json. Exit 1 on any non-allowed error,
 * 3 when the tour itself failed. Font scale and dark mode are restored afterwards.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { APP_ID, maestroDir, mobileRoot, stamp, takeOpt } from './test-tools/adb.mjs';
import { checkScreen, isAllowed } from './test-tools/a11y-checks.mjs';
import { createDeviceState } from './test-tools/device-state.mjs';
import { decodePng, estimateContrast } from './test-tools/png.mjs';
import { parseTargetArgs, withTarget } from './test-tools/target.mjs';
import { runTour } from './test-tools/tour.mjs';

const args = process.argv.slice(2);
const scales = (takeOpt(args, '--scales') ?? '1.0,2.0').split(',').map(Number);
const from = takeOpt(args, '--from');
const minContrast = Number(takeOpt(args, '--min-contrast') ?? 4.5);
const target = parseTargetArgs(args);

const allowFile = join(maestroDir, 'a11y-allowlist.json');
const allowlist = existsSync(allowFile)
  ? (JSON.parse(readFileSync(allowFile, 'utf8')).allow ?? [])
  : [];

/** Checks one captured screen. dir holds <name>.xml/.png (scale 1) and <name>@<scale>.xml/.png. */
function checkCaptured(dir, name, scale, density, screenSize) {
  const suffix = scale === 1 ? '' : `@${scale}`;
  const xmlPath = join(dir, `${name}${suffix}.xml`);
  if (!existsSync(xmlPath)) return [];
  const xml = readFileSync(xmlPath, 'utf8');
  const baseXml =
    scale !== 1 && existsSync(join(dir, `${name}.xml`))
      ? readFileSync(join(dir, `${name}.xml`), 'utf8')
      : null;
  const { findings, textNodes } = checkScreen({
    xml,
    density,
    screen: name,
    appId: APP_ID,
    screenSize,
    fontScale: scale,
    baseline: baseXml,
  });
  const pngPath = join(dir, `${name}${suffix}.png`);
  if (scale === 1 && existsSync(pngPath)) {
    const img = decodePng(readFileSync(pngPath));
    for (const n of textNodes) {
      const b = n.bounds;
      const c = estimateContrast(img, { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 });
      if (c && c.ratio < minContrast && c.ratio > 1.05)
        findings.push({
          screen: name,
          check: 'low-contrast',
          level: 'warning',
          id: n.attrs['resource-id'] ?? '',
          label: n.attrs.text,
          element: `text "${n.attrs.text.slice(0, 60)}" [${b.x0},${b.y0}][${b.x1},${b.y1}]`,
          message: `Estimated contrast ${c.ratio.toFixed(2)}:1 (fg rgb(${c.fg}) on bg rgb(${c.bg})); heuristic, verify by hand.`,
          fontScale: scale,
        });
    }
  }
  return findings;
}

let dir;
let meta;
let tourResults = [];
if (from) {
  dir = resolve(mobileRoot, from);
  meta = JSON.parse(readFileSync(join(dir, 'device.json'), 'utf8'));
} else {
  dir = join(maestroDir, 'artifacts', `a11y-${stamp()}`);
  mkdirSync(dir, { recursive: true });
  const code = await withTarget(
    target,
    'karyavali accessibility check',
    async ({ serial, adb }) => {
      meta = {
        serial,
        density: adb.density(),
        size: adb.size(),
        model: adb.prop('ro.product.model'),
        scales,
      };
      writeFileSync(join(dir, 'device.json'), JSON.stringify(meta, null, 2));
      const state = createDeviceState(serial);
      try {
        state.setNight(false);
        for (const scale of scales) {
          state.setFontScale(scale.toFixed(1));
          const suffix = scale === 1 ? '' : `@${scale}`;
          const { results } = await runTour({
            adb,
            device: serial,
            outDir: join(dir, 'tour', `scale-${scale}`),
            label: `font ${scale}`,
            onScreen: ({ name, png, xml }) => {
              writeFileSync(join(dir, `${name}${suffix}.png`), png);
              writeFileSync(join(dir, `${name}${suffix}.xml`), xml);
            },
          });
          tourResults.push(...results.map((r) => ({ ...r, scale })));
        }
      } finally {
        state.restore();
      }
      return 0;
    },
  ).catch((e) => {
    console.error(`[a11y] ${e.message}`);
    return 2;
  });
  if (code) process.exit(code);
}

// ------------------------------------------------------------------ check + report
const names = [
  ...new Set(
    readdirSync(dir)
      .filter((f) => /^[a-z-]+\.xml$/.test(f))
      .map((f) => f.replace('.xml', '')),
  ),
];
const all = [];
for (const name of names)
  for (const scale of meta.scales ?? scales)
    all.push(...checkCaptured(dir, name, scale, meta.density, meta.size));

// One line per unique finding (same check + element across scales/screens merged).
const unique = new Map();
for (const f of all) {
  const key = [f.check, f.screen, f.id, f.label, f.level].join('|');
  const seen = unique.get(key);
  if (seen) {
    if (!seen.scales.includes(f.fontScale)) seen.scales.push(f.fontScale);
    // Allowed only if every occurrence is (a hitSlop entry checks each measured size).
    seen.allowed = seen.allowed && isAllowed(f, allowlist);
  } else unique.set(key, { ...f, scales: [f.fontScale], allowed: isAllowed(f, allowlist) });
}
const list = [...unique.values()].sort((a, b) =>
  a.allowed !== b.allowed
    ? a.allowed
      ? 1
      : -1
    : a.level !== b.level
      ? a.level === 'error'
        ? -1
        : 1
      : a.screen.localeCompare(b.screen),
);
const errors = list.filter((f) => f.level === 'error' && !f.allowed);
const warnings = list.filter((f) => f.level === 'warning' && !f.allowed);
const cell = (s) =>
  String(s ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ');
const md = [
  `# Android accessibility check, ${new Date().toISOString()}`,
  '',
  `Device: ${meta.model ?? ''} ${meta.serial ?? ''} · density ${meta.density} · font scales ${(meta.scales ?? scales).join(', ')} · screens ${names.length}`,
  '',
  `**${errors.length} errors, ${warnings.length} warnings, ${list.filter((f) => f.allowed).length} allowed** (unique)`,
  ...(tourResults.length
    ? ['', '## Tour', '', ...tourResults.map((r) => `- font ${r.scale} ${r.name}: ${r.status}`)]
    : []),
  '',
  '## Findings',
  '',
  '| # | Level | Check | Screen | Font scale | Element | Message |',
  '|---|---|---|---|---|---|---|',
  ...list.map(
    (f, i) =>
      `| ${i + 1} | ${f.allowed ? 'allowed' : f.level} | ${f.check} | ${f.screen} | ${f.scales.join(', ')} | ${cell(f.element)} | ${cell(f.message)} |`,
  ),
  '',
].join('\n');
writeFileSync(join(dir, 'report.md'), md);
writeFileSync(
  join(dir, 'report.json'),
  JSON.stringify({ meta, tourResults, findings: list }, null, 2),
);
for (const f of [...errors, ...warnings])
  console.log(`${f.level.padEnd(7)} ${f.check.padEnd(16)} ${f.screen.padEnd(14)} ${f.element}`);
console.log(
  `\n${errors.length} errors, ${warnings.length} warnings. Report: ${relative(mobileRoot, join(dir, 'report.md'))}`,
);
const tourFailed = tourResults.some((r) => r.status === 'failed');
if (tourFailed) console.error('The screen tour failed part-way; later screens were not checked.');
process.exit(errors.length ? 1 : tourFailed ? 3 : 0);
