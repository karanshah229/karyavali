/**
 * Runs the Maestro CLI without a shell (so -e values with spaces or regex characters survive on
 * Windows) and builds the -e values for the dev test users.
 *
 * Test users (dev project karyavali-dev, phone auth test numbers; codes are dev-only):
 *   KV_COUNTRY_CODE           default 91 (KV_COUNTRY_NAME India, KV_COUNTRY_REGION in: picked in the Country sheet)
 *   KV_PHONE_<n>  n = 1..5    national digits, default 900000000<n>
 *   KV_CODE_<n> / KV_CODE     default 123456
 *   KV_NAME_<n>               profile name used on a first sign-in
 * Roles: 1 main user, 2 second user (emulator in two-user runs), 3 spare, 4 screenshot/a11y tour,
 * 5 never signs in (the "Not on Karyavali yet" contact).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { isWindows, javaHome, maestroBin, mobileRoot, toolEnv } from './adb.mjs';

const NAMES = { 1: 'Asha E2E', 2: 'Ravi E2E', 3: 'Meera E2E', 4: 'Tour E2E', 5: 'Never Joined' };

export function testUsers() {
  const cc = process.env.KV_COUNTRY_CODE ?? '91';
  const users = {};
  for (const n of [1, 2, 3, 4, 5]) {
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

/** Flow variables (-e) every flow and subflow may use. */
export function flowVars(extra = {}) {
  const vars = {
    CONTACTS_PERMISSION: 'allow',
    COUNTRY_NAME: process.env.KV_COUNTRY_NAME ?? 'India',
    COUNTRY_REGION: (process.env.KV_COUNTRY_REGION ?? 'in').toLowerCase(),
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
    if (quiet) {
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
    }
    child.on('error', (e) => {
      console.error(`Could not start Maestro: ${e.message}`);
      resolveP({ status: 1, out });
    });
    child.on('exit', (code) => resolveP({ status: code ?? 1, out }));
  });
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
