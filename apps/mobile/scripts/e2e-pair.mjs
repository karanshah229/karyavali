#!/usr/bin/env node
/**
 * Two-device hybrids (maestro/hybrid/<name>/hybrid.mjs with `devices: 2`): user A on the
 * karyavali_e2e emulator, user B on the shared phone, both signed in at once (m2-plan risk table).
 *
 *   npm run e2e:pair                                   all two-device hybrids
 *   npm run e2e:pair -- --apk android/app/build/outputs/apk/release/app-release.apk   install on both
 *   npm run e2e:pair -- --hybrid m2a-two-device        pick hybrids by folder name
 *   npm run e2e:pair -- --peer <serial>                the phone (default: the only attached phone)
 *   npm run e2e:pair -- --no-lock-wait                 fail at once if the phone is busy
 *
 * The phone lock is held for the whole run (refreshed every 5 minutes by phone-lock.mjs). Font
 * scale and dark mode are restored on both devices, the app is force-stopped and both are left on
 * the home screen. The emulator is booted if needed and left running (stop it with
 * `node scripts/test-tools/emulator.mjs stop`, which only kills emulator-5580).
 *
 * The hybrid gets ctx = { a, b, log, sleep }: a and b are the usual single-device contexts
 * (scripts/test-tools/hybrid.mjs). Artifacts: maestro/artifacts/pair-<time>/ (logcat per device).
 */
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  adbBin,
  APP_ID,
  listDevices,
  maestroDir,
  makeAdb,
  mobileRoot,
  repoRoot,
  sleep,
  stamp,
  takeFlag,
  takeOpt,
} from './test-tools/adb.mjs';
import { createDeviceState } from './test-tools/device-state.mjs';
import { startEmulator } from './test-tools/emulator.mjs';
import { loadHybrids, makeCtx } from './test-tools/hybrid.mjs';
import { maestroVersion } from './test-tools/maestro.mjs';
import { installApk } from './test-tools/target.mjs';

const args = process.argv.slice(2);
const apk = takeOpt(args, '--apk');
const peerOpt = takeOpt(args, '--peer');
const hybridOpt = takeOpt(args, '--hybrid');
const noLockWait = takeFlag(args, '--no-lock-wait');

function logcatTo(serial, file) {
  const adb = makeAdb(serial);
  const since = adb.shell('date', "+'%m-%d %H:%M:%S.000'").replace(/'/g, '');
  const p = spawn(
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
  p.stdout.pipe(createWriteStream(file));
  return p;
}

async function main() {
  const wanted = hybridOpt ? hybridOpt.split(',') : null;
  const hybrids = (await loadHybrids()).filter(
    (h) => h.devices === 2 && (!wanted || wanted.includes(h.id)),
  );
  if (!hybrids.length) throw new Error('No two-device hybrid matches.');

  const phone =
    peerOpt ??
    (() => {
      const physical = listDevices().filter((s) => !s.startsWith('emulator-'));
      if (physical.length !== 1)
        throw new Error(
          `Need exactly one attached phone (found: ${physical.join(', ') || 'none'}). Pass --peer <serial>.`,
        );
      return physical[0];
    })();
  const emu = await startEmulator();

  const body = async () => {
    const out = join(maestroDir, 'artifacts', `pair-${stamp()}`);
    mkdirSync(out, { recursive: true });
    const devices = [
      { role: 'a', serial: emu, isEmulator: true },
      { role: 'b', serial: phone, isEmulator: false },
    ];
    const phoneAdb = makeAdb(phone);
    if (phoneAdb.isLocked()) {
      phoneAdb.shell('input', 'keyevent', 'KEYCODE_WAKEUP');
      await sleep(1500);
      if (phoneAdb.isLocked())
        throw new Error('The phone is locked. Unlock it, keep the screen on, and run again.');
    }
    // The other project may have left its app in front: go Home (a key press only).
    phoneAdb.goHome();
    for (const d of devices) {
      if (apk) installApk(d.serial, apk);
      const installed = makeAdb(d.serial)
        .shell('pm', 'list', 'packages', APP_ID)
        .includes(`package:${APP_ID}`);
      if (!installed) throw new Error(`${APP_ID} is not installed on ${d.serial}. Pass --apk.`);
    }
    const states = devices.map((d) => createDeviceState(d.serial));
    const logcats = devices.map((d) => logcatTo(d.serial, join(out, `logcat-${d.role}.txt`)));
    console.log(
      `[pair] ${maestroVersion()}; A=${emu} B=${phone}; artifacts: ${relative(mobileRoot, out)}`,
    );
    const results = [];
    try {
      for (const h of hybrids) {
        console.log(`[pair] ${h.name}`);
        const t0 = Date.now();
        const ctxFor = (d) =>
          makeCtx({
            adb: makeAdb(d.serial),
            device: d.serial,
            isEmulator: d.isEmulator,
            dir: h.dir,
            outDir: join(out, h.id, d.role),
          });
        const ctx = {
          a: ctxFor(devices[0]),
          b: ctxFor(devices[1]),
          log: (...m) => console.log('   ', ...m),
          sleep,
        };
        try {
          await h.run(ctx);
          results.push({ name: h.name, status: 'PASSED', message: '' });
        } catch (e) {
          results.push({ name: h.name, status: 'FAILED', message: e.message });
        }
        results.at(-1).time = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[pair] ${results.at(-1).status} ${h.name} ${results.at(-1).message}`);
      }
    } finally {
      await sleep(1500);
      logcats.forEach((p) => p.kill());
      states.forEach((s) => s.restore());
      for (const d of devices) {
        const adb = makeAdb(d.serial);
        adb.shell('am', 'force-stop', APP_ID);
        adb.goHome();
      }
    }
    const md = [
      `# Two-device run ${new Date().toISOString()}`,
      '',
      `A: ${emu} (emulator) · B: ${phone}`,
      '',
      '| Hybrid | Result | Time (s) | Message |',
      '|---|---|---|---|',
      ...results.map(
        (r) =>
          `| ${r.name} | ${r.status} | ${r.time} | ${r.message.replace(/\|/g, '\\|').slice(0, 300)} |`,
      ),
      '',
    ].join('\n');
    writeFileSync(join(out, 'summary.md'), md);
    console.log(`\nSummary: ${relative(mobileRoot, join(out, 'summary.md'))}`);
    return results.every((r) => r.status === 'PASSED') ? 0 : 1;
  };

  if (process.env.KARYAVALI_PHONE_LOCK_HELD === '1') return body();
  const { withPhoneLock, release } = await import(
    pathToFileURL(join(repoRoot, 'scripts', 'phone-lock.mjs')).href
  );
  process.once('exit', () => release());
  process.once('SIGINT', () => process.exit(130));
  process.env.KARYAVALI_PHONE_LOCK_HELD = '1';
  return withPhoneLock('karyavali two-device e2e', body, { wait: !noLockWait });
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error(`[pair] ${e.message}`);
    process.exit(2);
  });
