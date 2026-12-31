#!/usr/bin/env node
/**
 * Maestro E2E flows (maestro/flows) on the shared Pixel or the karyavali_e2e emulator.
 *
 *   npm run e2e                                     all flows, the attached phone (takes the phone lock)
 *   npm run e2e -- --emulator                       all flows on the emulator (boots it headless; no lock)
 *   npm run e2e -- --device 32231JEGR12038          a specific device
 *   npm run e2e -- --apk android/app/build/outputs/apk/release/app-release.apk   install first
 *   npm run e2e -- --include-tags people            one tag group (tags: maestro/README.md)
 *   npm run e2e -- maestro/flows/onboarding-new-user.yaml   one flow
 *   npm run e2e -- --dark | --large-font            system dark mode (else light) / 200% font
 *
 * Other "--" options go to `maestro test` unchanged. Test numbers/codes: KV_* env vars
 * (scripts/test-tools/maestro.mjs). Artifacts (JUnit, screenshots, Maestro debug output, logcat)
 * go to maestro/artifacts/e2e-<time>/ (git-ignored). Font scale and dark mode are always restored,
 * the phone lock is released, and the phone is left awake on the home screen.
 */
import { spawn } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';

import { adbBin, maestroDir, mobileRoot, stamp, takeFlag, takeOpt } from './test-tools/adb.mjs';
import { createDeviceState } from './test-tools/device-state.mjs';
import { loadHybrids, makeCtx } from './test-tools/hybrid.mjs';
import { findPngs, maestroVersion, runMaestro } from './test-tools/maestro.mjs';
import { parseTargetArgs, withTarget } from './test-tools/target.mjs';

const args = process.argv.slice(2);
const target = parseTargetArgs(args);
const dark = takeFlag(args, '--dark');
const largeFont = takeFlag(args, '--large-font');
// Hybrid flows (maestro/hybrid/*): "all", a comma list of folder names, or "none".
const hybridOpt = takeOpt(args, '--hybrid');

const options = [];
const targets = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    options.push(args[i]);
    if (
      !args[i].includes('=') &&
      args[i + 1] &&
      !args[i + 1].startsWith('--') &&
      !/\.ya?ml$|[\\/]/.test(args[i + 1])
    )
      options.push(args[++i]);
  } else targets.push(args[i]);
}
const tagOpt = (flag) => {
  const i = options.indexOf(flag);
  return i >= 0 && options[i + 1] ? options[i + 1].split(',').map((t) => t.trim()) : null;
};
const includeTags = tagOpt('--include-tags');
const excludeTags = tagOpt('--exclude-tags') ?? [];
// Defaults: no targets → all flows + matching hybrids; targets → those flows only;
// --hybrid with no targets → hybrids only.
const runFlows = targets.length > 0 || !hybridOpt || hybridOpt === 'none';
const hybridSel = hybridOpt ?? (targets.length ? 'none' : 'all');
if (!targets.length && (includeTags || excludeTags.length)) {
  // Maestro refuses a folder whose config.yaml orders flows the tag filter removes, so pick the
  // matching files here (in config order) and drop the tag options.
  targets.push(...flowsByTags(includeTags, excludeTags));
  for (const flag of ['--include-tags', '--exclude-tags']) {
    const i = options.indexOf(flag);
    if (i >= 0) options.splice(i, 2);
  }
  if (!targets.length) console.log('[e2e] no flow matches the tags; hybrids only');
}
const noFlowsLeft = runFlows && !targets.length && (includeTags || excludeTags.length);
if (!targets.length) targets.push(join('maestro', 'flows'));

/** Flow files in maestro/flows whose tags match, ordered like config.yaml's flowsOrder. */
function flowsByTags(include, exclude) {
  const dir = join(maestroDir, 'flows');
  const order = (readFileSync(join(dir, 'config.yaml'), 'utf8').match(/^ {4}- (.+)$/gm) ?? []).map(
    (l) => l.replace(/^ {4}- /, '').replace(/^['"]|['"]$/g, ''),
  );
  const flows = readdirSync(dir)
    .filter((n) => /\.ya?ml$/.test(n) && n !== 'config.yaml')
    .map((n) => {
      const head = readFileSync(join(dir, n), 'utf8').split(/^---$/m)[0];
      const name =
        head
          .match(/^name:\s*(.+)$/m)?.[1]
          .trim()
          .replace(/^['"]|['"]$/g, '') ?? n;
      const tagBlock = head.match(/^tags:\r?\n((?:[ \t]+- .+\r?\n?)+)/m)?.[1] ?? '';
      const tags = [...tagBlock.matchAll(/- (\S+)/g)].map((m) => m[1]);
      return { file: join('maestro', 'flows', n), name, tags };
    })
    .filter(
      (x) =>
        (!include || x.tags.some((t) => include.includes(t))) &&
        !x.tags.some((t) => exclude.includes(t)),
    );
  const rank = (x) => (order.indexOf(x.name) < 0 ? 999 : order.indexOf(x.name));
  return flows.sort((a, b) => rank(a) - rank(b)).map((x) => x.file);
}

/** Per-flow results from Maestro's JUnit report. */
function parseJunit(file) {
  if (!existsSync(file)) return [];
  const xml = readFileSync(file, 'utf8');
  return [...xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)].map((m) => {
    const name = m[1].match(/name="([^"]*)"/)?.[1] ?? '?';
    const time = m[1].match(/time="([^"]*)"/)?.[1] ?? '';
    const failure = m[3]?.match(
      /<(failure|error)([^>]*)>([\s\S]*?)<\/\1>|<(failure|error)([^>]*)\/>/,
    );
    const message = failure
      ? (failure[3] ?? '').trim() ||
        ((failure[2] ?? failure[5] ?? '').match(/message="([^"]*)"/)?.[1] ?? '')
      : '';
    return { name, time, status: failure ? 'FAILED' : 'PASSED', message };
  });
}

const exitCode = await withTarget(
  target,
  'karyavali maestro e2e',
  async ({ serial, adb, isEmulator }) => {
    const out = join(maestroDir, 'artifacts', `e2e-${stamp()}-${isEmulator ? 'emulator' : serial}`);
    mkdirSync(out, { recursive: true });
    const state = createDeviceState(serial);
    let logcat = null;
    try {
      // Always set: a scheduled switch to light waits until the phone is idle, so it can still be dark.
      state.setNight(dark);
      if (largeFont) state.setFontScale('2.0');
      const since = adb.shell('date', "+'%m-%d %H:%M:%S.000'").replace(/'/g, '');
      logcat = spawn(
        adbBin(),
        [
          '-s',
          serial,
          'logcat',
          '-v',
          'time',
          '-T',
          since,
          'ReactNativeJS:V',
          'ReactNative:V',
          'AndroidRuntime:E',
          '*:S',
        ],
        { stdio: ['ignore', 'pipe', 'ignore'] },
      );
      logcat.stdout.pipe(createWriteStream(join(out, 'logcat.txt')));
      console.log(
        `[e2e] ${maestroVersion()} on ${serial}; artifacts: ${relative(mobileRoot, out)}`,
      );
      const junit = join(out, 'junit.xml');
      let status = 0;
      if (runFlows && !noFlowsLeft) {
        ({ status } = await runMaestro({
          device: serial,
          targets,
          outDir: out,
          options: ['--format', 'junit', '--output', junit, ...options],
        }));
      }
      const hybridResults = [];
      if (hybridSel !== 'none') {
        const wanted = hybridSel === 'all' ? null : hybridSel.split(',');
        for (const h of await loadHybrids()) {
          if (wanted && !wanted.includes(h.id)) continue;
          if (!wanted && includeTags && !h.tags.some((t) => includeTags.includes(t))) continue;
          if (h.tags.some((t) => excludeTags.includes(t))) continue;
          if (h.devices === 2) {
            // Needs the emulator and the phone at once: scripts/e2e-pair.mjs.
            hybridResults.push({
              name: h.name,
              time: '',
              status: 'SKIPPED',
              message: 'two devices: npm run e2e:pair',
            });
            continue;
          }
          if (h.emulatorOnly && !isEmulator) {
            hybridResults.push({
              name: h.name,
              time: '',
              status: 'SKIPPED',
              message: 'emulator only',
            });
            continue;
          }
          console.log(`[hybrid] ${h.name}`);
          const t0 = Date.now();
          try {
            await h.run(
              makeCtx({
                adb,
                device: serial,
                isEmulator,
                dir: h.dir,
                outDir: join(out, 'hybrid', h.id),
              }),
            );
            hybridResults.push({
              name: h.name,
              time: ((Date.now() - t0) / 1000).toFixed(1),
              status: 'PASSED',
              message: '',
            });
          } catch (e) {
            status = status || 1;
            hybridResults.push({
              name: h.name,
              time: ((Date.now() - t0) / 1000).toFixed(1),
              status: 'FAILED',
              message: e.message,
            });
          } finally {
            if (isEmulator) {
              adb.shell('svc', 'wifi', 'enable');
              adb.shell('svc', 'data', 'enable');
            }
          }
          console.log(
            `[hybrid] ${hybridResults.at(-1).status} ${h.name}${hybridResults.at(-1).message ? ': ' + hybridResults.at(-1).message : ''}`,
          );
        }
      }
      // App log for the run (crashes, JS errors): streamed while the run goes, because the
      // Pixel's log buffer only holds about a minute and a dump at the end comes back empty.
      await new Promise((r) => setTimeout(r, 1500));
      logcat.kill();

      const results = [...(runFlows ? parseJunit(junit) : []), ...hybridResults];
      const shots = findPngs(out).map((p) => relative(out, p));
      const md = [
        `# E2E run ${new Date().toISOString()}`,
        '',
        `Device: ${serial}${isEmulator ? ' (emulator)' : ''} · dark ${dark} · font scale ${largeFont ? '2.0' : 'unchanged'} · maestro exit ${status}`,
        '',
        '| Flow | Result | Time (s) | Message |',
        '|---|---|---|---|',
        ...results.map(
          (r) =>
            `| ${r.name} | ${r.status} | ${r.time} | ${r.message.replace(/\|/g, '\\|').slice(0, 200)} |`,
        ),
        '',
        `Screenshots: ${shots.length}`,
        ...shots.map((s) => `- ${s.replace(/\\/g, '/')}`),
        '',
      ].join('\n');
      writeFileSync(join(out, 'summary.md'), md);
      console.log(`\n${results.map((r) => `${r.status.padEnd(7)} ${r.name}`).join('\n')}`);
      console.log(`\nSummary: ${relative(mobileRoot, join(out, 'summary.md'))}`);
      return status;
    } finally {
      logcat?.kill();
      state.restore();
    }
  },
).catch((e) => {
  console.error(`[e2e] ${e.message}`);
  return 2;
});
process.exit(exitCode);
