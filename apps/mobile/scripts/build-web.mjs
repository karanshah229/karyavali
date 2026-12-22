#!/usr/bin/env node
/**
 * Builds the web app into dist/<env>/ (.ai/engineering/web.md).
 *
 *   npm run build:web          karyavali-dev
 *   npm run build:web:prod     karyavali-prod
 *
 * Needs firebase-config/<env>/web.json (Firebase console > Project settings > Web app).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appEnv = process.argv.includes('--prod') ? 'prod' : 'dev';
const config = path.join(root, 'firebase-config', appEnv, 'web.json');
const log = (message) => console.log(`[build-web] ${message}`);

if (!existsSync(config)) {
  log(`Missing ${config}. See .ai/engineering/web.md.`);
  process.exit(1);
}
const projectId = JSON.parse(readFileSync(config, 'utf8')).projectId;
if (projectId !== `karyavali-${appEnv}`) {
  log(`${config} is for ${projectId}, expected karyavali-${appEnv}.`);
  process.exit(1);
}

const out = path.join('dist', appEnv);
rmSync(path.join(root, out), { recursive: true, force: true });
const result = spawnSync(
  'npx',
  // --clear: Metro caches the app config (and so the Firebase project) between builds.
  ['expo', 'export', '--platform', 'web', '--output-dir', out, '--clear'],
  {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, APP_ENV: appEnv, CI: '1' },
  },
);
if (result.status !== 0) process.exit(result.status ?? 1);

const outDir = path.join(root, out);
const fail = (message) => {
  log(message);
  process.exit(1);
};

// Page details Expo's template leaves out.
const index = path.join(outDir, 'index.html');
const html = readFileSync(index, 'utf8').replace(
  '</head>',
  [
    '<meta name="description" content="Plan tasks and share them with the people you know.">',
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#FFFFFF">',
    '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0A0A0A">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<link rel="apple-touch-icon" href="/icon-192.png">',
    '</head>',
  ].join(''),
);
if (!html.includes('rel="manifest"')) fail('index.html has no </head>; page details not added.');
writeFileSync(index, html);

// Android app links: the certificates that may open this site's links in the app (public values).
// Each environment lists every signing key whose installs may open the links (SHA-256).
const CERTIFICATES = {
  dev: [
    // android/app/debug.keystore, React Native's public debug key.
    'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C',
  ],
  prod: [
    // The upload key: sideloaded prod APKs (`apksigner verify --print-certs` on a prod APK).
    '70D401E9E514FB842E49872A7903D21AB266A78C20946B113E159190A245CC4C'.match(/../g).join(':'),
    // Google Play app signing, current classical key (KD-36; Play Console › App integrity).
    '08:56:82:98:37:B2:FE:47:54:20:96:B2:0B:89:92:1A:A2:A2:DA:90:2B:A3:35:CE:BD:82:6C:E2:96:F6:AE:B1',
    // Google Play app signing, current post-quantum key.
    '8D:B9:AA:26:76:2F:21:51:D2:ED:A9:E4:9E:45:58:53:7A:44:AC:01:8E:A4:93:AC:BF:D9:7D:6A:9E:5D:18:5F',
    // Google Play app signing, earlier key (the one Play's own Digital Asset Links snippet lists).
    '48:8E:5A:92:B7:1A:62:4C:68:F4:F0:B6:44:32:F9:FE:24:F2:75:19:0A:7A:B3:36:1F:98:D3:1B:DD:0E:42:9D',
  ],
};
mkdirSync(path.join(outDir, '.well-known'), { recursive: true });
writeFileSync(
  path.join(outDir, '.well-known', 'assetlinks.json'),
  JSON.stringify([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'com.karyavali.app',
        sha256_cert_fingerprints: CERTIFICATES[appEnv],
      },
    },
  ]),
);

// The service worker saves every file of this build, so the app opens without a connection.
const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map(
    (f) => `/${path.relative(outDir, path.join(f.parentPath, f.name)).split(path.sep).join('/')}`,
  )
  .filter(
    (f) => f !== '/sw.js' && f !== '/metadata.json' && !f.startsWith('/.') && !f.endsWith('.map'),
  )
  .sort();
const hash = createHash('sha256');
for (const file of files) hash.update(file).update(readFileSync(path.join(outDir, file)));
const worker = path.join(outDir, 'sw.js');
const source = readFileSync(worker, 'utf8');
if (!source.includes("'__VERSION__'") || !source.includes("['__FILES__']"))
  fail('sw.js: the version or file list marker is missing.');
writeFileSync(
  worker,
  source
    .replace('__VERSION__', hash.digest('hex').slice(0, 12))
    .replace("['__FILES__']", JSON.stringify(files)),
);
log(`Web app for karyavali-${appEnv}: ${outDir} (${files.length} files saved for offline use)`);
