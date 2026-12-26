/**
 * Picks the device for a run and wraps the run in the shared phone lock when it is a physical
 * phone (the emulator needs no lock).
 *
 *   --emulator          boot / reuse the karyavali_e2e emulator (headless)
 *   --device <serial>   a specific device (ANDROID_SERIAL also works)
 *   (neither)           the only attached physical phone
 *   --apk <path>        install this APK first (scripts/android-install.mjs, answers Play Protect)
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { APP_ID, listDevices, makeAdb, mobileRoot, repoRoot, takeFlag, takeOpt } from './adb.mjs';
import { EMU_SERIAL, startEmulator } from './emulator.mjs';

export function parseTargetArgs(args) {
  return {
    emulator: takeFlag(args, '--emulator'),
    device: takeOpt(args, '--device') ?? process.env.ANDROID_SERIAL,
    apk: takeOpt(args, '--apk'),
    noLock: takeFlag(args, '--no-lock-wait'),
  };
}

async function resolveSerial({ emulator, device }) {
  if (emulator) return startEmulator();
  if (device) return device;
  const physical = listDevices().filter((s) => !s.startsWith('emulator-'));
  if (physical.length === 1) return physical[0];
  if (!physical.length) throw new Error('No phone attached. Use --emulator or --device <serial>.');
  throw new Error(`Several phones attached (${physical.join(', ')}). Pass --device <serial>.`);
}

export function installApk(serial, apk) {
  const path = resolve(mobileRoot, apk);
  if (!existsSync(path)) throw new Error(`APK not found: ${path}`);
  console.log(`[install] ${path} → ${serial}`);
  const r = spawnSync(
    process.execPath,
    [join(repoRoot, 'scripts', 'android-install.mjs'), path, '--serial', serial],
    {
      stdio: 'inherit',
    },
  );
  if (r.status !== 0) throw new Error('APK install failed (see output above).');
}

/**
 * Tests run only against karyavali-dev. The live app has the same package name, so when an install
 * fails it can still be on the phone, and a test would then sign in on the live server.
 */
export function assertDevApp(adb, serial) {
  const apk = adb
    .shell('pm', 'path', APP_ID)
    .split('\n')
    .map((line) => line.trim().replace(/^package:/, ''))
    .find((path) => path.endsWith('/base.apk'));
  if (!apk) throw new Error(`${APP_ID} is not installed on ${serial}. Pass --apk <path>.`);
  const count = adb
    .shell(`unzip -p '${apk}' resources.arsc | grep -c karyavali-dev || true`)
    .trim();
  if (!/^[1-9]\d*$/.test(count))
    throw new Error(
      `The app on ${serial} is not a dev build (karyavali-dev). Tests never run on the live app: install a dev APK first.`,
    );
}

/**
 * Runs fn({ serial, adb, isEmulator }) on the chosen device. Physical phones: holds the shared
 * phone lock (waiting politely, refreshed by the helper) unless KARYAVALI_PHONE_LOCK_HELD=1
 * (an outer script already holds it). Afterwards the phone is woken and left on the home screen.
 */
export async function withTarget(opts, purpose, fn) {
  const serial = await resolveSerial(opts);
  const adb = makeAdb(serial);
  const isEmulator = serial.startsWith('emulator-') || serial === EMU_SERIAL;
  const body = async () => {
    if (!isEmulator && adb.isLocked()) {
      adb.shell('input', 'keyevent', 'KEYCODE_WAKEUP');
      await new Promise((r) => setTimeout(r, 1500));
      if (adb.isLocked())
        throw new Error('The phone is locked. Unlock it, keep the screen on, and run again.');
    }
    // Another project may hand the lock back with its own app still in front, which the focus
    // guard (rightly) treats as a foreign window. Home is a key press, nothing in that app is touched.
    if (!isEmulator) adb.goHome();
    if (opts.apk) installApk(serial, opts.apk);
    assertDevApp(adb, serial);
    try {
      return await fn({ serial, adb, isEmulator });
    } finally {
      adb.shell('am', 'force-stop', APP_ID);
      adb.goHome();
    }
  };
  if (isEmulator || process.env.KARYAVALI_PHONE_LOCK_HELD === '1') return body();
  const lockUrl = pathToFileURL(join(repoRoot, 'scripts', 'phone-lock.mjs')).href;
  const { withPhoneLock, release } = await import(lockUrl);
  // Ctrl+C / crash: give the lock back (release() only removes our own line).
  process.once('exit', () => release());
  process.once('SIGINT', () => process.exit(130));
  process.env.KARYAVALI_PHONE_LOCK_HELD = '1';
  try {
    return await withPhoneLock(purpose, body, { wait: !opts.noLock });
  } finally {
    delete process.env.KARYAVALI_PHONE_LOCK_HELD;
  }
}
