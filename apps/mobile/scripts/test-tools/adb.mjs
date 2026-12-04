/**
 * Small adb / SDK / Maestro helpers shared by e2e.mjs, screenshots.mjs and a11y-android.mjs.
 * Nothing here changes global environment variables: paths are resolved per call and passed to
 * child processes through their own `env`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const isWindows = process.platform === 'win32';
/** apps/mobile */
export const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** repository root */
export const repoRoot = resolve(mobileRoot, '..', '..');
export const maestroDir = join(mobileRoot, 'maestro');
export const APP_ID = 'com.karyavali.app';

export function androidHome() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
    join(homedir(), 'Library', 'Android', 'sdk'),
    join(homedir(), 'Android', 'Sdk'),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

export function adbBin() {
  const local = join(androidHome() ?? '', 'platform-tools', isWindows ? 'adb.exe' : 'adb');
  return existsSync(local) ? local : 'adb';
}

/** Java 17+ for Maestro: MAESTRO_JAVA_HOME, JAVA_HOME, then the known local JDKs. */
export function javaHome() {
  const candidates = [
    process.env.MAESTRO_JAVA_HOME,
    process.env.JAVA_HOME,
    'D:\\projects\\quoreka\\local\\tools\\zulu17.70.113-ca-jdk17.0.21.0.3-win_x64',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(join(p, 'bin', isWindows ? 'java.exe' : 'java')));
}

export function maestroBin() {
  if (process.env.MAESTRO_BIN) return process.env.MAESTRO_BIN;
  const local = join(homedir(), '.maestro', 'bin', isWindows ? 'maestro.bat' : 'maestro');
  return existsSync(local) ? local : 'maestro';
}

export function toolEnv(extra = {}) {
  const jh = javaHome();
  const sdk = androidHome();
  const sep = isWindows ? ';' : ':';
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const extraPath = [jh && join(jh, 'bin'), sdk && join(sdk, 'platform-tools')].filter(Boolean);
  return {
    ...process.env,
    ...(jh ? { JAVA_HOME: jh } : {}),
    ...(sdk ? { ANDROID_HOME: sdk } : {}),
    [pathKey]: [...extraPath, process.env[pathKey] ?? ''].join(sep),
    MAESTRO_CLI_NO_ANALYTICS: '1',
    MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: 'true',
    ...extra,
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeAdb(serial) {
  const bin = adbBin();
  const base = serial ? ['-s', serial] : [];
  const run = (args, opts = {}) =>
    spawnSync(bin, [...base, ...args], {
      encoding: opts.encoding === null ? undefined : 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: opts.timeout ?? 120_000,
    });
  const shell = (...args) => {
    const r = run(['shell', ...args]);
    return (r.stdout ?? '').toString().trim();
  };
  return {
    serial,
    run,
    shell,
    getSetting: (ns, key) => {
      const v = shell('settings', 'get', ns, key);
      return v === 'null' || v === '' ? null : v;
    },
    putSetting: (ns, key, value) =>
      value === null || value === undefined
        ? shell('settings', 'delete', ns, key)
        : shell('settings', 'put', ns, key, String(value)),
    prop: (name) => shell('getprop', name),
    density() {
      const out = shell('wm', 'density');
      const override = out.match(/Override density:\s*(\d+)/);
      const physical = out.match(/Physical density:\s*(\d+)/);
      return Number((override ?? physical)?.[1] ?? 420);
    },
    size() {
      const out = shell('wm', 'size');
      const m = (out.match(/Override size:\s*(\d+)x(\d+)/) ?? out.match(/(\d+)x(\d+)/)) || [];
      return { width: Number(m[1] ?? 1080), height: Number(m[2] ?? 2400) };
    },
    /** PNG bytes of the current screen. */
    screencap() {
      const r = run(['exec-out', 'screencap', '-p'], { encoding: null });
      return r.stdout;
    },
    screencapTo(file) {
      const buf = this.screencap();
      if (!buf || buf.length < 100) throw new Error('screencap returned no image');
      writeFileSync(file, buf);
    },
    /** uiautomator XML of the current screen ('' on failure). */
    dumpUi() {
      for (let i = 0; i < 3; i++) {
        const out = run(['exec-out', 'uiautomator', 'dump', '/dev/tty']).stdout ?? '';
        const xml = out.slice(out.indexOf('<?xml'), out.lastIndexOf('</hierarchy>') + 12);
        if (xml.startsWith('<?xml')) return xml;
        const r2 = shell('uiautomator', 'dump', '/sdcard/kv-a11y.xml');
        if (/dumped to/i.test(r2)) {
          const x = shell('cat', '/sdcard/kv-a11y.xml');
          if (x.startsWith('<?xml')) return x;
        }
        // Maestro's on-device driver can outlive the CLI and keep the UiAutomation connection
        // ("Killed"): stop it (only ever called between our own Maestro runs, under the lock).
        shell('am', 'force-stop', 'dev.mobile.maestro');
        shell('am', 'force-stop', 'dev.mobile.maestro.test');
      }
      return '';
    },
    isLocked() {
      const w = shell('dumpsys', 'window');
      return /isKeyguardShowing=true|mShowingLockscreen=true|mDreamingLockscreen=true/.test(w);
    },
    goHome() {
      shell('input', 'keyevent', 'KEYCODE_WAKEUP');
      shell('input', 'keyevent', 'KEYCODE_HOME');
    },
    isEmulator() {
      return (serial ?? '').startsWith('emulator-') || shell('getprop', 'ro.kernel.qemu') === '1';
    },
  };
}

/** Attached devices in state "device". */
export function listDevices() {
  const r = spawnSync(adbBin(), ['devices'], { encoding: 'utf8' });
  return (r.stdout ?? '')
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p[1] === 'device')
    .map((p) => p[0]);
}

/** A filesystem-safe name for a device, used for screenshot folders. */
export function deviceSlug(adb) {
  if (adb.isEmulator()) {
    const r = adb.run(['emu', 'avd', 'name']);
    const name = (r.stdout ?? '').split(/\r?\n/)[0].trim();
    return `emu-${(name || 'emulator').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}`;
  }
  const model = adb.prop('ro.product.model') || adb.serial || 'device';
  return model
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

export function stamp() {
  return new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
}

/** Common CLI parsing: pulls "--flag value" / "--flag" out of argv (mutates). */
export function takeOpt(args, flag) {
  const at = args.indexOf(flag);
  if (at < 0) return undefined;
  const v = args[at + 1];
  args.splice(at, 2);
  return v;
}
export function takeFlag(args, flag) {
  const at = args.indexOf(flag);
  if (at < 0) return false;
  args.splice(at, 1);
  return true;
}
