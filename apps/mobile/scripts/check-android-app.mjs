// Opens a finished APK or App Bundle and checks that it belongs to the right environment (KD-69):
// Firebase project, web address, update channel and name. build-android-release.mjs runs it after
// every build. By hand:
//
//   node scripts/check-android-app.mjs <file.apk|file.aab> dev|prod
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const EXPECTED = {
  dev: { project: 'karyavali-dev', host: 'karyavali-dev.web.app', name: 'Karyavali Dev' },
  prod: { project: 'karyavali-prod', host: 'karyavali.web.app', name: 'Karyavali' },
};

/** Reads single files out of a zip (APK and AAB are zips): `(name) => Buffer | undefined`. */
function openZip(file) {
  const zip = readFileSync(file);
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error('not a zip file');
  const entries = new Map();
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left -= 1) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('damaged zip file');
    const nameLength = zip.readUInt16LE(at + 28);
    entries.set(zip.toString('utf8', at + 46, at + 46 + nameLength), {
      method: zip.readUInt16LE(at + 10),
      size: zip.readUInt32LE(at + 20),
      offset: zip.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return (name) => {
    const entry = entries.get(name);
    if (!entry) return undefined;
    const { method, size, offset } = entry;
    const start = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28);
    const data = zip.subarray(start, start + size);
    return method === 0 ? data : inflateRawSync(data);
  };
}

/** What is wrong with the app file, in words; empty when it belongs to `appEnv`. */
export function checkAndroidApp(file, appEnv) {
  const want = EXPECTED[appEnv];
  const other = EXPECTED[appEnv === 'prod' ? 'dev' : 'prod'];
  if (!want) throw new Error(`Unknown environment ${appEnv}: use dev or prod.`);
  const problems = [];
  const same = (what, found, wanted) => {
    if (found !== wanted) problems.push(`${what} is ${found ?? 'missing'}, not ${wanted}`);
  };
  try {
    const read = openZip(file);
    const isBundle = file.endsWith('.aab');
    const need = (name) => {
      const data = read(name);
      if (!data) throw new Error(`${name} is missing`);
      // Compiled Android files hold their text as UTF-8 or UTF-16. Compared as strings: Node 26.13's
      // Buffer.includes(text, 0, 'utf16le') sometimes never returns.
      const bytes = data.toString('latin1');
      const has = (text) =>
        bytes.includes(text) || bytes.includes(Buffer.from(text, 'utf16le').toString('latin1'));
      return { data, has };
    };

    // The settings the app reads at start (src/lib/env.ts).
    const config = JSON.parse(need(`${isBundle ? 'base/' : ''}assets/app.config`).data.toString());
    same('app environment', config.extra?.appEnv, appEnv);
    same('app name', config.name, want.name);
    same('update channel', config.updates?.requestHeaders?.['expo-channel-name'], appEnv);
    const hosts = (config.android?.intentFilters ?? []).flatMap(({ data }) =>
      [data ?? []].flat().map(({ host }) => host),
    );
    same('web address in the settings', [...new Set(hosts)].join(', ') || undefined, want.host);

    // The Firebase project of the native code (google-services.json) and the name under the icon.
    const resources = need(isBundle ? 'base/resources.pb' : 'resources.arsc');
    if (!resources.has(want.project)) problems.push(`Firebase project ${want.project} is missing`);
    if (resources.has(other.project)) problems.push(`Firebase project ${other.project} is in it`);
    if (resources.has(EXPECTED.dev.name) !== (appEnv === 'dev'))
      problems.push(`the name under the icon is not ${want.name}`);

    // The links that open the app, and the native update channel.
    const manifest = need(isBundle ? 'base/manifest/AndroidManifest.xml' : 'AndroidManifest.xml');
    if (!manifest.has(want.host)) problems.push(`web address ${want.host} is missing`);
    if (manifest.has(other.host)) problems.push(`web address ${other.host} is in it`);
    if (!manifest.has(`"expo-channel-name":"${appEnv}"`))
      problems.push(`native update channel is not ${appEnv}`);
  } catch (error) {
    problems.push(`could not be checked: ${error.message}`);
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, appEnv] = process.argv.slice(2);
  if (!file || !EXPECTED[appEnv]) {
    console.error('Usage: node scripts/check-android-app.mjs <file.apk|file.aab> dev|prod');
    process.exit(1);
  }
  const problems = checkAndroidApp(file, appEnv);
  for (const problem of problems) console.error(`${path.basename(file)}: ${problem}`);
  if (problems.length) process.exit(1);
  console.log(`${path.basename(file)} is a ${appEnv} app.`);
}
