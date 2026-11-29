#!/usr/bin/env node
/**
 * Install an APK on the connected Android phone and answer Play Protect's
 * "Send app for a security check?" prompt with "Don't send" (owner's instruction).
 * It never taps "Install anyway" on a blocked/unsafe warning: that is reported instead.
 *
 *   node scripts/android-install.mjs <path-to.apk> [--serial <id>]
 *
 * Caller is expected to hold the phone lock (scripts/phone-lock.mjs).
 */
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const apk = args.find((a) => a.endsWith('.apk'));
const serialIdx = args.indexOf('--serial');
const serial = serialIdx >= 0 ? args[serialIdx + 1] : process.env.ANDROID_SERIAL;
if (!apk || !existsSync(apk)) {
  console.error('Usage: node scripts/android-install.mjs <apk> [--serial id]');
  process.exit(1);
}
const adbArgs = (a) => (serial ? ['-s', serial, ...a] : a);
const adb = (...a) => execFileSync('adb', adbArgs(a), { encoding: 'utf8' });

const DONT_SEND =
  /text="(Don['’]t send|Don['’]t Send)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/;
const BLOCKED = /(Install anyway|Unsafe app blocked|Harmful app blocked)/i;

function dumpUi() {
  try {
    adb('shell', 'uiautomator', 'dump', '/sdcard/kv-ui.xml');
    return adb('shell', 'cat', '/sdcard/kv-ui.xml');
  } catch {
    return '';
  }
}

const install = spawn('adb', adbArgs(['install', '-r', '-d', apk]), {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let out = '';
install.stdout.on('data', (d) => (out += d));
install.stderr.on('data', (d) => (out += d));
let done = false;
install.on('exit', () => (done = true));

const started = Date.now();
let warned = false;
while (!done && Date.now() - started < 5 * 60 * 1000) {
  await new Promise((r) => setTimeout(r, 1500));
  const xml = dumpUi();
  const m = xml.match(DONT_SEND);
  if (m) {
    const x = Math.round((+m[2] + +m[4]) / 2);
    const y = Math.round((+m[3] + +m[5]) / 2);
    adb('shell', 'input', 'tap', String(x), String(y));
    console.log(`[install] tapped "Don't send" at ${x},${y}`);
  } else if (!warned && BLOCKED.test(xml)) {
    warned = true;
    console.warn(
      '[install] Play Protect shows a block/"Install anyway" screen. Not tapping it; owner decision needed.',
    );
  }
}
console.log(out.trim());
process.exit(/Success/.test(out) ? 0 : 1);
