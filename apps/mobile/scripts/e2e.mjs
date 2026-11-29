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
 *   npm run e2e -- --dark | --large-font            run under system dark mode / 200% font
 *
 * Other "--" options go to `maestro test` unchanged. Test numbers/codes: KV_* env vars
 * (scripts/test-tools/maestro.mjs). Artifacts (JUnit, screenshots, Maestro debug output, logcat)
 * go to maestro/artifacts/e2e-<time>/ (git-ignored). Font scale and dark mode are always restored,
 * the phone lock is released, and the phone is left awake on the home screen.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

import { maestroDir, mobileRoot, stamp, takeFlag } from './test-tools/adb.mjs';
import { createDeviceState } from './test-tools/device-state.mjs';
import { findPngs, maestroVersion, runMaestro } from './test-tools/maestro.mjs';
import { parseTargetArgs, withTarget } from './test-tools/target.mjs';

const args = process.argv.slice(2);
const target = parseTargetArgs(args);
const dark = takeFlag(args, '--dark');
const largeFont = takeFlag(args, '--large-font');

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
if (!targets.length) targets.push(join('maestro', 'flows'));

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
    try {
      if (dark) state.setNight(true);
      if (largeFont) state.setFontScale('2.0');
      const since = adb.shell('date', "+'%m-%d %H:%M:%S.000'").replace(/'/g, '');
      console.log(
        `[e2e] ${maestroVersion()} on ${serial}; artifacts: ${relative(mobileRoot, out)}`,
      );
      const junit = join(out, 'junit.xml');
      const { status } = await runMaestro({
        device: serial,
        targets,
        outDir: out,
        options: ['--format', 'junit', '--output', junit, ...options],
      });
      // App log for the run (crashes, JS errors).
      const log = adb.run([
        'logcat',
        '-d',
        '-v',
        'time',
        '-T',
        since,
        'ReactNativeJS:V',
        'ReactNative:V',
        'AndroidRuntime:E',
        '*:S',
      ]);
      writeFileSync(join(out, 'logcat.txt'), log.stdout ?? '');

      const results = parseJunit(junit);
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
      state.restore();
    }
  },
).catch((e) => {
  console.error(`[e2e] ${e.message}`);
  return 2;
});
process.exit(exitCode);
