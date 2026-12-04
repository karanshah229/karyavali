/**
 * Android emulator for E2E: creates the AVD "karyavali_e2e" (if missing) from a system image
 * already in <sdk>/system-images, boots it headless on a fixed console port and waits for boot.
 *
 * avdmanager (cmdline-tools) is used when installed; otherwise the AVD files are written
 * directly (same layout avdmanager produces). Nothing outside ~/.android/avd/karyavali_e2e* is
 * touched; other AVDs are left alone.
 *
 *   node scripts/test-tools/emulator.mjs start|stop|status
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { androidHome, isWindows, makeAdb, sleep } from './adb.mjs';

export const AVD_NAME = process.env.KARYAVALI_AVD ?? 'karyavali_e2e';
export const EMU_PORT = Number(process.env.KARYAVALI_EMU_PORT ?? 5580);
export const EMU_SERIAL = `emulator-${EMU_PORT}`;

function avdHome() {
  if (process.env.ANDROID_AVD_HOME) return process.env.ANDROID_AVD_HOME;
  const user = process.env.ANDROID_USER_HOME ?? join(homedir(), '.android');
  return join(user, 'avd');
}

function emulatorBin(sdk) {
  return join(sdk, 'emulator', isWindows ? 'emulator.exe' : 'emulator');
}

/** Newest x86_64 / arm64 system image present, preferring google_apis(_playstore). */
export function findSystemImage(sdk = androidHome()) {
  const root = join(sdk, 'system-images');
  if (!existsSync(root)) return null;
  const abi = process.arch === 'arm64' ? 'arm64-v8a' : 'x86_64';
  const found = [];
  for (const api of readdirSync(root)) {
    for (const tag of readdirSync(join(root, api))) {
      if (
        existsSync(join(root, api, tag, abi, 'system.img')) ||
        existsSync(join(root, api, tag, abi, 'kernel-ranchu'))
      )
        found.push({ api, tag, abi, apiNum: parseFloat(api.replace(/[^0-9.]/g, '')) || 0 });
    }
  }
  const rank = (t) => (t === 'google_apis' ? 2 : t === 'google_apis_playstore' ? 1 : 0);
  found.sort((a, b) => b.apiNum - a.apiNum || rank(b.tag) - rank(a.tag));
  return found[0] ?? null;
}

export function listAvds(sdk = androidHome()) {
  const r = spawnSync(emulatorBin(sdk), ['-list-avds'], { encoding: 'utf8' });
  return (r.stdout ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('INFO'));
}

export function ensureAvd(sdk = androidHome()) {
  if (listAvds(sdk).includes(AVD_NAME)) return AVD_NAME;
  const img = findSystemImage(sdk);
  if (!img)
    throw new Error(
      `No system image under ${join(sdk, 'system-images')}; install one with sdkmanager.`,
    );
  const pkg = `system-images;${img.api};${img.tag};${img.abi}`;
  const avdmanager = join(
    sdk,
    'cmdline-tools',
    'latest',
    'bin',
    isWindows ? 'avdmanager.bat' : 'avdmanager',
  );
  const home = avdHome();
  const dir = join(home, `${AVD_NAME}.avd`);
  if (existsSync(avdmanager)) {
    spawnSync(
      avdmanager,
      ['create', 'avd', '-n', AVD_NAME, '-k', pkg, '-d', 'pixel_6a', '--force'],
      {
        input: 'no\n',
        encoding: 'utf8',
        shell: isWindows,
        env: { ...process.env, ANDROID_HOME: sdk },
      },
    );
  } else {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(home, `${AVD_NAME}.ini`),
      [
        `avd.ini.encoding=UTF-8`,
        `path=${dir}`,
        `path.rel=avd${isWindows ? '\\' : '/'}${AVD_NAME}.avd`,
        `target=${img.api}`,
        '',
      ].join('\n'),
    );
  }
  // Pixel 6a-like screen (1080x2400 @ 420 dpi) so screenshots line up with the phone's.
  const sep = isWindows ? '\\' : '/';
  const config = {
    'avd.ini.encoding': 'UTF-8',
    AvdId: AVD_NAME,
    'avd.ini.displayname': 'Karyavali E2E',
    'abi.type': img.abi,
    'hw.cpu.arch': img.abi === 'x86_64' ? 'x86_64' : 'arm64',
    'image.sysdir.1': ['system-images', img.api, img.tag, img.abi, ''].join(sep),
    'tag.id': img.tag,
    'PlayStore.enabled': img.tag.includes('playstore') ? 'true' : 'false',
    target: img.api,
    'hw.lcd.width': 1080,
    'hw.lcd.height': 2400,
    'hw.lcd.density': 420,
    'hw.ramSize': 4096,
    'vm.heapSize': 512,
    'hw.cpu.ncore': 4,
    'hw.keyboard': 'yes',
    'hw.gpu.enabled': 'yes',
    'hw.gpu.mode': 'auto',
    'hw.mainKeys': 'no',
    'hw.initialOrientation': 'portrait',
    'disk.dataPartition.size': '6G',
    'fastboot.forceColdBoot': 'no',
    showDeviceFrame: 'no',
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'config.ini'),
    Object.entries(config)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') + '\n',
  );
  return AVD_NAME;
}

/**
 * A freshly booted (or overloaded) emulator shows "System UI isn't responding"-style dialogs for a
 * while. This is our own emulator, so answer them with "Wait" until the focus has been free of
 * them for 30 s (max 5 min). Never used on a physical phone.
 */
export async function settle(adb, maxMs = 5 * 60_000) {
  const start = Date.now();
  let calmSince = Date.now();
  while (Date.now() - start < maxMs) {
    const focus = adb.shell('dumpsys', 'window').match(/mCurrentFocus=[^\n]*/)?.[0] ?? '';
    if (/Not Responding/.test(focus)) {
      calmSince = Date.now();
      const xml = adb.dumpUi();
      const m = xml.match(
        /resource-id="android:id\/aerr_wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/,
      );
      if (m) {
        adb.shell('input', 'tap', String((+m[1] + +m[3]) >> 1), String((+m[2] + +m[4]) >> 1));
        console.log('[emulator] answered an ANR dialog with "Wait"');
      }
    } else if (Date.now() - calmSince > 30_000) return;
    await sleep(3000);
  }
}

export async function waitForBoot(serial = EMU_SERIAL, timeoutMs = 6 * 60_000) {
  const adb = makeAdb(serial);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (adb.prop('sys.boot_completed') === '1') {
      // Keep the screen on and unlocked for the run; animations off for stable screenshots.
      adb.shell('input', 'keyevent', 'KEYCODE_WAKEUP');
      adb.shell('wm', 'dismiss-keyguard');
      adb.shell('svc', 'power', 'stayon', 'true');
      for (const k of [
        'window_animation_scale',
        'transition_animation_scale',
        'animator_duration_scale',
      ])
        adb.shell('settings', 'put', 'global', k, '0');
      await settle(adb);
      return adb;
    }
    await sleep(3000);
  }
  throw new Error(`Emulator ${serial} did not finish booting in ${timeoutMs / 1000}s`);
}

/** Boots the E2E emulator headless (no-op when it is already running). Returns its serial. */
export async function startEmulator({ window = false } = {}) {
  const sdk = androidHome();
  const adb = makeAdb(EMU_SERIAL);
  if (adb.run(['get-state']).stdout?.trim() === 'device') {
    await waitForBoot();
    return EMU_SERIAL;
  }
  ensureAvd(sdk);
  const args = [
    '-avd',
    AVD_NAME,
    '-port',
    String(EMU_PORT),
    '-no-audio',
    '-no-boot-anim',
    '-no-snapshot-save',
  ];
  if (!window) args.push('-no-window', '-gpu', 'swiftshader_indirect');
  const child = spawn(emulatorBin(sdk), args, {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk },
  });
  child.unref();
  console.log(`[emulator] booting ${AVD_NAME} as ${EMU_SERIAL}${window ? '' : ' (headless)'}…`);
  makeAdb(EMU_SERIAL).run(['wait-for-device'], { timeout: 180_000 });
  await waitForBoot();
  console.log('[emulator] ready');
  return EMU_SERIAL;
}

export function stopEmulator() {
  makeAdb(EMU_SERIAL).run(['emu', 'kill']);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2] ?? 'status';
  if (cmd === 'start')
    console.log(await startEmulator({ window: process.argv.includes('--window') }));
  else if (cmd === 'stop') stopEmulator();
  else if (cmd === 'create') console.log(ensureAvd());
  else console.log({ avds: listAvds(), image: findSystemImage(), serial: EMU_SERIAL });
}
