#!/usr/bin/env node
/**
 * Screenshot regression check.
 *
 *   npm run screenshots -- --emulator                capture light, dark and 200%-font on the emulator, compare
 *   npm run screenshots                              same on the attached phone (takes the phone lock)
 *   npm run screenshots -- --themes dark             only some themes (light,dark,large)
 *   npm run screenshots -- --compare-only            compare what is already in current/ (no device)
 *   npm run screenshots -- --threshold 0.1 --max-diff 0.002
 *   npm run screenshots:approve [-- --device-name pixel-6a]   current → baseline (all devices by default)
 *   npm run screenshots:approve -- --only board-light,board-dark   only these screens (<screen>-<theme>,
 *                                                    or a bare <screen> for all its themes)
 *
 * Captures the screen tour (maestro/tour/steps, scripts/test-tools/tour.mjs) into
 * maestro/screenshots/current/<device>/<screen>-<theme>.png, compares with
 * maestro/screenshots/baseline/<device>/ (pixelmatch-style per-pixel YIQ threshold; status bar,
 * navigation bar, focused text fields and the ids and texts (dates, "updated … ago") in maestro/screenshots/masks.json are masked),
 * writes diff images and report.md / report.html to maestro/screenshots/diff/<device>/, and exits
 * 1 when any screen differs by more than --max-diff (fraction of pixels, default 0.002).
 * Missing baselines are reported (approve them) but do not fail the run.
 * Font scale and dark mode are restored afterwards; "large" = light theme at font scale 2.0.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';

import { deviceSlug, maestroDir, mobileRoot, stamp, takeFlag, takeOpt } from './test-tools/adb.mjs';
import { parseHierarchy, walk } from './test-tools/a11y-checks.mjs';
import { createDeviceState } from './test-tools/device-state.mjs';
import { compareImages, comparator, maskRects, readPng, writePng } from './test-tools/png.mjs';
import { parseTargetArgs, withTarget } from './test-tools/target.mjs';
import { runTour } from './test-tools/tour.mjs';

const SHOTS = join(maestroDir, 'screenshots');
const args = process.argv.slice(2);
const approve = takeFlag(args, '--approve');
const only = takeOpt(args, '--only')
  ?.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const compareOnly = takeFlag(args, '--compare-only');
const themes = (takeOpt(args, '--themes') ?? 'light,dark,large').split(',').map((s) => s.trim());
const threshold = Number(takeOpt(args, '--threshold') ?? process.env.KV_SHOT_THRESHOLD ?? 0.1);
const maxDiff = Number(takeOpt(args, '--max-diff') ?? process.env.KV_SHOT_MAX_DIFF ?? 0.002);
let deviceName = takeOpt(args, '--device-name');
const target = parseTargetArgs(args);

const config = existsSync(join(SHOTS, 'masks.json'))
  ? JSON.parse(readFileSync(join(SHOTS, 'masks.json'), 'utf8'))
  : {};

// ---------------------------------------------------------------- approve
if (approve) {
  const cur = join(SHOTS, 'current');
  const devices = deviceName ? [deviceName] : existsSync(cur) ? readdirSync(cur) : [];
  if (!devices.length) {
    console.error(
      'Nothing in maestro/screenshots/current/ to approve. Run `npm run screenshots` first.',
    );
    process.exit(1);
  }
  for (const d of devices) {
    const from = join(cur, d);
    const to = join(SHOTS, 'baseline', d);
    mkdirSync(to, { recursive: true });
    const picked = (f) => {
      if (!only) return true;
      const name = f.replace(/\.(png|masks\.json)$/, '');
      return only.some((o) => name === o || name.replace(/-(light|dark|large)$/, '') === o);
    };
    const files = readdirSync(from).filter(
      (f) => (f.endsWith('.png') || f.endsWith('.masks.json')) && picked(f),
    );
    for (const f of files) copyFileSync(join(from, f), join(to, f));
    console.log(
      `Approved ${files.filter((f) => f.endsWith('.png')).length} screenshots for ${d} → ${relative(mobileRoot, to)}`,
    );
  }
  process.exit(0);
}

// ---------------------------------------------------------------- capture
/**
 * Rectangles (px) that must not count: system bars, an open keyboard, focused fields, configured
 * ids and texts.
 */
function masksFor(adb, xml) {
  const rects = [];
  const win = adb.shell('dumpsys', 'window');
  const size = adb.size();
  const density = adb.density();
  const sb = win.match(/type=statusBars[^\n]*?frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  const statusH = sb ? Number(sb[4]) : Math.round((24 * density) / 160);
  rects.push({ x: 0, y: 0, w: size.width, h: Math.max(statusH, Math.round((24 * density) / 160)) });
  const nb = win.match(/type=navigationBars[^\n]*?frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  if (nb && Number(nb[2]) > size.height / 2)
    rects.push({ x: 0, y: Number(nb[2]), w: size.width, h: size.height - Number(nb[2]) });
  // An open keyboard (Gboard's theme, suggestions and toolbar vary by device and day).
  const ime = win.match(/type=ime frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\][^\n]*visible=true/);
  if (ime && Number(ime[2]) < Number(ime[4]))
    rects.push({ x: 0, y: Number(ime[2]), w: size.width, h: size.height - Number(ime[2]) });
  if (xml) {
    const ids = (config.ids ?? []).map((s) => new RegExp(`^(?:${s})$`));
    // Text that changes with the day (dates, "updated 4 days ago") and has no testID.
    const texts = (config.texts ?? []).map((s) => new RegExp(`^(?:${s})$`));
    for (const n of walk(parseHierarchy(xml))) {
      if (!n.bounds) continue;
      const id = n.attrs['resource-id'] ?? '';
      const focusedField = /EditText/.test(n.attrs.class ?? '') && n.attrs.focused === 'true';
      const text = n.attrs.text ?? '';
      if (
        focusedField ||
        (id && ids.some((re) => re.test(id))) ||
        (text && texts.some((re) => re.test(text)))
      )
        rects.push({
          x: n.bounds.x0,
          y: n.bounds.y0,
          w: n.bounds.x1 - n.bounds.x0,
          h: n.bounds.y1 - n.bounds.y0,
        });
    }
  }
  return rects;
}

let tourStatus = [];
if (!compareOnly) {
  const code = await withTarget(target, 'karyavali screenshots', async ({ serial, adb }) => {
    deviceName ??= deviceSlug(adb);
    const curDir = join(SHOTS, 'current', deviceName);
    for (const t of themes) {
      if (existsSync(curDir))
        for (const f of readdirSync(curDir)) if (f.includes(`-${t}.`)) rmSync(join(curDir, f));
    }
    mkdirSync(curDir, { recursive: true });
    const state = createDeviceState(serial);
    try {
      for (const theme of themes) {
        state.apply(theme);
        const work = join(maestroDir, 'artifacts', `screenshots-${stamp()}-${theme}`);
        const { results } = await runTour({
          adb,
          device: serial,
          outDir: work,
          label: theme,
          onScreen: ({ name, png, xml }) => {
            writeFileSync(join(curDir, `${name}-${theme}.png`), png);
            writeFileSync(
              join(curDir, `${name}-${theme}.masks.json`),
              JSON.stringify(masksFor(adb, xml)),
            );
          },
        });
        tourStatus.push(...results.map((r) => ({ ...r, theme })));
      }
    } finally {
      state.restore();
    }
    return 0;
  }).catch((e) => {
    console.error(`[screenshots] ${e.message}`);
    return 2;
  });
  if (code) process.exit(code);
}

// ---------------------------------------------------------------- compare
const curRoot = join(SHOTS, 'current');
const devices = deviceName ? [deviceName] : existsSync(curRoot) ? readdirSync(curRoot) : [];
let regressions = 0;
for (const d of devices) {
  const cur = join(curRoot, d);
  const base = join(SHOTS, 'baseline', d);
  const diffDir = join(SHOTS, 'diff', d);
  rmSync(diffDir, { recursive: true, force: true });
  mkdirSync(diffDir, { recursive: true });
  const curFiles = existsSync(cur) ? readdirSync(cur).filter((f) => f.endsWith('.png')) : [];
  const baseFiles = existsSync(base) ? readdirSync(base).filter((f) => f.endsWith('.png')) : [];
  const names = [...new Set([...curFiles, ...baseFiles])].sort();
  const rows = [];
  for (const f of names) {
    const inCur = curFiles.includes(f);
    const inBase = baseFiles.includes(f);
    if (!inBase) {
      rows.push({ f, status: 'new', note: 'no baseline (run screenshots:approve)' });
      continue;
    }
    if (!inCur) {
      rows.push({ f, status: 'missing', note: 'not captured this run' });
      continue;
    }
    let a;
    let b;
    try {
      a = readPng(join(base, f));
      b = readPng(join(cur, f));
    } catch (e) {
      // A screencap over wireless adb can come back empty: report it, keep comparing the rest.
      regressions++;
      rows.push({ f, status: 'unreadable', note: `PNG could not be read (${e.message})` });
      continue;
    }
    if (a.width !== b.width || a.height !== b.height) {
      regressions++;
      rows.push({
        f,
        status: 'FAIL',
        note: `size ${a.width}x${a.height} → ${b.width}x${b.height}`,
      });
      continue;
    }
    const load = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : []);
    const rects = [
      ...load(join(base, f.replace('.png', '.masks.json'))),
      ...load(join(cur, f.replace('.png', '.masks.json'))),
    ];
    maskRects(a, rects);
    maskRects(b, rects);
    const r = compareImages(a, b, { threshold });
    const bad = r.ratio > maxDiff;
    if (bad) regressions++;
    if (r.diffPixels) writePng(join(diffDir, f), r.diff);
    rows.push({
      f,
      status: bad ? 'FAIL' : 'ok',
      note: `${r.diffPixels} px (${(r.ratio * 100).toFixed(3)}%)`,
      diff: r.diffPixels > 0,
    });
  }
  const rel = (p) => relative(diffDir, p).replace(/\\/g, '/');
  const md = [
    `# Screenshots ${d}`,
    '',
    `${new Date().toISOString()} · comparator ${comparator} · threshold ${threshold} · max diff ${(maxDiff * 100).toFixed(2)}%`,
    '',
    `${rows.filter((r) => r.status === 'FAIL').length} failed, ${rows.filter((r) => r.status === 'ok').length} ok, ${rows.filter((r) => r.status === 'new').length} new, ${rows.filter((r) => r.status === 'missing').length} missing`,
    ...(tourStatus.length
      ? ['', '## Tour', '', ...tourStatus.map((t) => `- ${t.theme} ${t.name}: ${t.status}`)]
      : []),
    '',
    '| Screenshot | Result | Detail |',
    '|---|---|---|',
    ...rows.map((r) => `| ${r.f} | ${r.status} | ${r.note} |`),
    '',
  ].join('\n');
  writeFileSync(join(diffDir, 'report.md'), md);
  const img = (p) => (existsSync(p) ? `<img src="${rel(p)}" loading="lazy">` : '<span>—</span>');
  const html = `<!doctype html><meta charset="utf-8"><title>Screenshots ${d}</title>
<style>body{font:14px system-ui;margin:16px}td{vertical-align:top;padding:4px}img{width:220px;border:1px solid #ccc}.FAIL{color:#b00020;font-weight:700}</style>
<h1>Screenshots ${d}</h1><p>threshold ${threshold}, max diff ${(maxDiff * 100).toFixed(2)}%, ${comparator}</p>
<table><tr><th>Name</th><th>Result</th><th>Baseline</th><th>Current</th><th>Diff</th></tr>
${rows
  .map(
    (r) =>
      `<tr><td>${r.f}</td><td class="${r.status}">${r.status}<br>${r.note}</td><td>${img(join(base, r.f))}</td><td>${img(join(cur, r.f))}</td><td>${r.diff ? img(join(diffDir, r.f)) : ''}</td></tr>`,
  )
  .join('\n')}</table>`;
  writeFileSync(join(diffDir, 'report.html'), html);
  console.log(`\n[${d}] ${md.split('\n')[4]}`);
  for (const r of rows.filter((x) => x.status !== 'ok'))
    console.log(`  ${r.status.padEnd(7)} ${r.f}  ${r.note}`);
  console.log(`  Report: ${relative(mobileRoot, join(diffDir, 'report.html'))}`);
}
const tourFailed = tourStatus.some((t) => t.status === 'failed');
if (tourFailed)
  console.error('\nThe screen tour failed part-way (see above); later screens were not captured.');
process.exit(regressions ? 1 : tourFailed ? 3 : 0);
