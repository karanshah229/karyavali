#!/usr/bin/env node
// Downloads the Firebase app config files for an environment into
// apps/mobile/firebase-config/<env>/ (git-ignored). Needs `firebase login` with
// access to the project.
//
//   npm run firebase:config            # dev (default)
//   npm run firebase:config -- dev prod
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const PROJECTS = { dev: 'karyavali-dev', prod: 'karyavali-prod' };
const FILES = { ANDROID: 'google-services.json', IOS: 'GoogleService-Info.plist' };

function firebaseBin() {
  const exe = isWin ? 'firebase.cmd' : 'firebase';
  const candidates = [
    process.env.FIREBASE_BIN,
    path.join(root, 'functions', 'node_modules', '.bin', exe),
    path.join(root, 'node_modules', '.bin', exe),
    // global npm installs live next to node.exe on Windows (nvm), in ../bin elsewhere
    path.join(path.dirname(process.execPath), exe),
  ].filter(Boolean);
  return candidates.find((c) => existsSync(c)) ?? 'firebase';
}

const bin = firebaseBin();
// shell: true is needed for .cmd shims on Windows, so quote paths with spaces.
const firebase = isWin && bin.includes(' ') ? `"${bin}"` : bin;
const run = (args) =>
  execFileSync(firebase, args, {
    cwd: root,
    encoding: 'utf8',
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

const envs = process.argv.slice(2).length ? process.argv.slice(2) : ['dev'];
let failed = false;
for (const env of envs) {
  const project = PROJECTS[env];
  if (!project) {
    console.error(`Unknown env "${env}" (expected ${Object.keys(PROJECTS).join(', ')})`);
    failed = true;
    continue;
  }
  const dir = path.join(root, 'apps', 'mobile', 'firebase-config', env);
  mkdirSync(dir, { recursive: true });
  for (const [platform, file] of Object.entries(FILES)) {
    const apps =
      JSON.parse(run(['apps:list', platform, '--project', project, '--json'])).result ?? [];
    const app = apps.find((a) => (a.packageName ?? a.bundleId) === 'com.karyavali.app') ?? apps[0];
    if (!app) {
      console.warn(`${env}: no ${platform} app registered in ${project}, skipping ${file}`);
      failed = true;
      continue;
    }
    const { result } = JSON.parse(
      run(['apps:sdkconfig', platform, app.appId, '--project', project, '--json']),
    );
    writeFileSync(path.join(dir, file), result.fileContents);
    console.log(`${env}: wrote apps/mobile/firebase-config/${env}/${file}`);
  }
}
process.exit(failed ? 1 : 0);
