/**
 * Runs the Maestro CLI without a shell (so -e values with spaces or regex characters survive on
 * Windows) and builds the -e values for the dev test users.
 *
 * Test users (dev project karyavali-dev, phone auth test numbers; codes are dev-only):
 *   KV_COUNTRY_CODE           default 91 (KV_COUNTRY_NAME India, KV_COUNTRY_REGION in: picked in the Country sheet)
 *   KV_PHONE_<n>  n = 1..6    national digits, default 900000000<n>
 *   KV_CODE_<n> / KV_CODE     default 123456
 *   KV_NAME_<n>               profile name used on a first sign-in
 * Roles: 1 main user, 2 second user (emulator in two-user runs), 3 spare (store screenshots on the web), 4 screenshot/a11y tour,
 * 5 never signs in (the "Not on Karyavali yet" contact), 6 throwaway: signs up and deletes its account
 * (delete-account flow, KD-36).
 */
import { execFile, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { adbBin, isWindows, javaHome, maestroBin, mobileRoot, toolEnv } from './adb.mjs';

const NAMES = {
  1: 'Asha E2E',
  2: 'Ravi E2E',
  3: 'Meera E2E',
  4: 'Tour E2E',
  5: 'Never Joined',
  6: 'Delete E2E',
};

export function testUsers() {
  const cc = process.env.KV_COUNTRY_CODE ?? '91';
  const users = {};
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const phone = (process.env[`KV_PHONE_${n}`] ?? `900000000${n}`).replace(/\D/g, '');
    const last = phone.slice(-5).split('').join('[ -]?');
    users[n] = {
      phone,
      e164: `${cc}${phone}`,
      shown: `.*${last}$`,
      code: process.env[`KV_CODE_${n}`] ?? process.env.KV_CODE ?? '123456',
      name: process.env[`KV_NAME_${n}`] ?? NAMES[n],
    };
  }
  return users;
}

/**
 * Per-run ids so M1 flows create fresh, findable data: RUN (e.g. "4kq9z", used in titles) and
 * RUNKEY (4 letters; flows prefix one letter to make a unique 5-letter project key). Computed once
 * per process, overridable with KV_RUN / KV_RUNKEY.
 */
let ids;
export function runIds() {
  if (!ids) {
    const t = Math.floor(Date.now() / 1000);
    let n = t % 456976;
    let key = '';
    for (let i = 0; i < 4; i++) {
      key = String.fromCharCode(65 + (n % 26)) + key;
      n = Math.floor(n / 26);
    }
    ids = {
      RUN: process.env.KV_RUN ?? t.toString(36).slice(-5),
      RUNKEY: process.env.KV_RUNKEY ?? key,
    };
  }
  return ids;
}

/** Flow variables (-e) every flow and subflow may use. */
export function flowVars(extra = {}) {
  const vars = {
    CONTACTS_PERMISSION: 'allow',
    COUNTRY_NAME: process.env.KV_COUNTRY_NAME ?? 'India',
    COUNTRY_REGION: (process.env.KV_COUNTRY_REGION ?? 'in').toLowerCase(),
    ...runIds(),
  };
  for (const [n, u] of Object.entries(testUsers())) {
    Object.assign(vars, {
      [`PHONE_${n}`]: u.phone,
      [`E164_${n}`]: u.e164,
      [`SHOWN_${n}`]: u.shown,
      [`CODE_${n}`]: u.code,
      [`NAME_${n}`]: u.name,
    });
  }
  return { ...vars, ...extra };
}

/** [command, prefixArgs] that start Maestro without a shell. */
function maestroCommand() {
  const bin = maestroBin();
  if (!isWindows) return [bin, []];
  // maestro.bat → java -classpath <home>/lib/* maestro.cli.AppKt
  const home = bin.endsWith('.bat') ? join(dirname(bin), '..') : join(homedir(), '.maestro');
  const jh = javaHome();
  if (!jh || !existsSync(join(home, 'lib'))) {
    throw new Error(
      'Maestro or Java 17 not found. Set MAESTRO_BIN / MAESTRO_JAVA_HOME (see maestro/README.md).',
    );
  }
  return [
    join(jh, 'bin', 'java.exe'),
    [
      '--enable-native-access=ALL-UNNAMED',
      '-classpath',
      join(home, 'lib', '*'),
      'maestro.cli.AppKt',
    ],
  ];
}

/**
 * Focus guard: while Maestro runs, the focused window must belong to our app. Other windows are
 * tolerated only briefly (launcher / no focus during app start, max 2 min) or explicitly
 * (the permission controller: flows only ever answer "Don't allow"). Anything else — a Gboard
 * dialog, Play Protect, a system or other-app dialog — stops the run at once so no flow taps
 * OK / Accept in someone else's window. The window name and a screenshot are reported.
 */
// Polls every ~500 ms; physical devices stop on the first foreign sighting, the emulator on the
// second (load flicker).
const OWN = /com\.karyavali\.app/;
const PERMISSION = /com\.(google\.)?android\.permissioncontroller/;
/** The system photo picker: only for runs with a flow that chooses a photo itself (KD-87). */
const PHOTO_PICKER = /com\.(google\.)?android\.(providers\.media\.)?photopicker/;
const choosesPhoto = (target) => {
  const file = resolve(mobileRoot, target);
  return (
    statSync(file, { throwIfNoEntry: false })?.isFile() === true &&
    readFileSync(file, 'utf8').includes('subflows/media/choose-photo.yaml')
  );
};
// IME windows can hold focus for a moment while the keyboard opens; never a target for our taps.
const TRANSIENT = /nexuslauncher|launcher3|InputMethod|^$|null/i;
function focusedWindow(device) {
  return new Promise((res) => {
    execFile(
      adbBin(),
      // Filter on the device: the full dump is large and slow to pull every 500 ms.
      ['-s', device, 'shell', "dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'"],
      { maxBuffer: 32 * 1024 * 1024, timeout: 8000 },
      (err, stdout) => {
        if (err) return res(null);
        const out = String(stdout);
        const m =
          out.match(/mCurrentFocus=Window\{\S+ \S+ ([^}]*)\}/) ?? out.match(/mCurrentFocus=(null)/);
        const win = m ? m[1].trim() : '';
        // Untitled windows (e.g. an RN Modal) belong to the focused app.
        const app = out.match(/mFocusedApp=\S+\{\S+ \S+ ([^\s/}]+)/)?.[1] ?? '';
        res(win === '' && app ? app : win);
      },
    );
  });
}
function startGuard(device, child, outDir, photos, onViolation) {
  let transientSince = null;
  let strikes = 0;
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    const win = await focusedWindow(device);
    if (stopped) return;
    if (win === null) {
      // dumpsys failed or timed out (wireless adb hiccup): keep watching.
      timer = setTimeout(tick, 500);
      return;
    }
    if (device.startsWith('emulator-') && /Not Responding/.test(win)) {
      // Our own overloaded emulator: dismiss the system ANR dialog (Back = "Wait") and go on.
      // Re-check right before pressing: if the dialog closed by itself meanwhile, Back would land
      // in the app and move the flow one screen back.
      const again = await focusedWindow(device);
      if (again && /Not Responding/.test(again)) {
        console.error(`
[guard] emulator: "${win}" dismissed with Back (Wait)`);
        execFile(adbBin(), ['-s', device, 'shell', 'input', 'keyevent', 'KEYCODE_BACK'], () => {});
      }
      timer = setTimeout(tick, 1500);
      return;
    }
    if (OWN.test(win) || PERMISSION.test(win) || (photos && PHOTO_PICKER.test(win))) {
      transientSince = null;
      strikes = 0;
    } else if (TRANSIENT.test(win)) {
      transientSince ??= Date.now();
      // Launcher / no focus: fine while Maestro (re)starts the app. A clearState launch over
      // wireless adb can keep the launcher in front for over 30 s, so allow 2 min either way;
      // flows select by id, so nothing in the launcher can be tapped by accident.
      if (Date.now() - transientSince > 120_000) return violate(win);
    } else if (++strikes >= (device.startsWith('emulator-') ? 2 : 1)) return violate(win);
    // Physical devices stop on the first sighting; the emulator keeps 2 strikes because its
    // focus flickers under load. The guard detects, it cannot prevent: a tap already queued
    // in the same ~500 ms can still land.
    timer = setTimeout(tick, 500);
  };
  const violate = (win) => {
    stopped = true;
    try {
      child.kill();
    } catch {
      /* already gone */
    }
    try {
      const dir = outDir ?? mobileRoot;
      mkdirSync(dir, { recursive: true });
      const png = spawnSync(adbBin(), ['-s', device, 'exec-out', 'screencap', '-p'], {
        maxBuffer: 32 * 1024 * 1024,
      }).stdout;
      if (png) writeFileSync(join(dir, 'foreign-window.png'), png);
      writeFileSync(
        join(dir, 'foreign-window.txt'),
        `${win}
`,
      );
    } catch {
      /* best effort */
    }
    onViolation(win);
  };
  let timer = setTimeout(tick, 1500);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/**
 * maestro [--device d] test -e … [--test-output-dir out] [options] targets
 * Resolves with the exit code. Output streams to the console unless quiet.
 */
export function runMaestro({
  device,
  targets,
  vars = flowVars(),
  outDir,
  options = [],
  quiet = false,
  guard = true,
}) {
  const [cmd, prefix] = maestroCommand();
  const args = [
    ...prefix,
    ...(device ? ['--device', device] : []),
    'test',
    ...Object.entries(vars).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    ...(outDir ? ['--test-output-dir', outDir, '--debug-output', join(outDir, 'debug')] : []),
    ...options,
    ...targets,
  ];
  return new Promise((resolveP) => {
    const child = spawn(cmd, args, {
      cwd: mobileRoot,
      env: toolEnv(),
      stdio: ['ignore', quiet ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit'],
    });
    let out = '';
    let foreign = null;
    const stopGuard =
      guard && device
        ? startGuard(device, child, outDir, targets.some(choosesPhoto), (win) => {
            foreign = win;
            const msg = `
[guard] STOPPED: focused window is "${win}", not com.karyavali.app. The run was stopped; check foreign-window.png for anything a tap may have reached.
`;
            out += msg;
            if (!quiet) console.error(msg);
          })
        : () => {};
    if (quiet) {
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
    }
    child.on('error', (e) => {
      console.error(`Could not start Maestro: ${e.message}`);
      resolveP({ status: 1, out });
    });
    child.on('exit', (code) => {
      stopGuard();
      cleanMaestroTemp();
      resolveP({ status: foreign ? 3 : (code ?? 1), out, foreign });
    });
  });
}

/**
 * Maestro 2.12 copies its two driver APKs (~12 MB each) into the temp folder on every run and never
 * deletes them; a day of tours filled C: on the shared machine (2026-12-05). Removes copies older
 * than 15 minutes (a run in progress keeps its own; on Windows a file in use cannot be deleted).
 */
export function cleanMaestroTemp() {
  const dir = tmpdir();
  const cutoff = Date.now() - 15 * 60 * 1000;
  try {
    for (const name of readdirSync(dir)) {
      if (!/^maestro-(app|server)\d+\.apk$/.test(name)) continue;
      const file = join(dir, name);
      try {
        if (statSync(file).mtimeMs < cutoff) unlinkSync(file);
      } catch {
        /* in use or already gone */
      }
    }
  } catch {
    /* temp folder unreadable: nothing to do */
  }
}

export function maestroVersion() {
  try {
    const [cmd, prefix] = maestroCommand();
    return spawnSync(cmd, [...prefix, '--version'], {
      encoding: 'utf8',
      env: toolEnv(),
    }).stdout.trim();
  } catch (e) {
    return `unavailable (${e.message})`;
  }
}

/** All PNGs Maestro's takeScreenshot wrote under an output dir (recursively). */
export function findPngs(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) findPngs(p, acc);
    else if (e.name.endsWith('.png')) acc.push(p);
  }
  return acc;
}
