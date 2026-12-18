#!/usr/bin/env node
// Runs the locally installed firebase-tools with a Java runtime the emulators
// accept (firebase-tools 15 needs Java 21+), for this process only. Nothing
// global changes (other projects on this machine use Java 17).
//
// Java lookup order: KARYAVALI_JAVA_HOME, JAVA_HOME, `java` on PATH, then
// well-known install folders (Temurin 21 first, Android Studio's JBR last).
//
// For demo-* projects (emulator tests) it also writes functions/.secret.local
// with the fixed test PHONE_HMAC_SECRET, so the Functions emulator never asks
// Secret Manager for it.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  CROSS_SERVICE_ROLE,
  checkStorageRulesIam,
  deploysStorage,
  fixCommand,
  readFirebaserc,
  resolveProject,
} from '../../scripts/storage-rules-iam.mjs';

const MIN_JAVA = 21;
const isWin = process.platform === 'win32';
const javaExe = isWin ? 'java.exe' : 'java';
const functionsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function javaMajor(javaBin) {
  try {
    const r = spawnSync(javaBin, ['-version'], { encoding: 'utf8' });
    const out = `${r.stderr ?? ''}${r.stdout ?? ''}`;
    const m = out.match(/version "(\d+)(?:\.(\d+))?/);
    if (!m) return 0;
    const major = Number(m[1]);
    return major === 1 ? Number(m[2] ?? 0) : major;
  } catch {
    return 0;
  }
}

function candidateHomes() {
  const homes = [];
  const roots = isWin
    ? [
        'C:\\Program Files\\Eclipse Adoptium',
        'C:\\Program Files\\Java',
        'C:\\Program Files\\Microsoft',
        'C:\\Program Files\\Amazon Corretto',
        'C:\\Program Files\\Zulu',
        'C:\\Program Files\\Android\\Android Studio\\jbr',
      ]
    : [
        '/Library/Java/JavaVirtualMachines',
        '/usr/lib/jvm',
        '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
        '/opt/android-studio/jbr',
      ];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    homes.push(root);
    try {
      for (const d of readdirSync(root).sort().reverse()) {
        homes.push(path.join(root, d));
        homes.push(path.join(root, d, 'Contents', 'Home'));
      }
    } catch {
      /* ignore unreadable folders */
    }
  }
  return homes;
}

const env = { ...process.env };
const okHome = (h) =>
  h &&
  existsSync(path.join(h, 'bin', javaExe)) &&
  javaMajor(path.join(h, 'bin', javaExe)) >= MIN_JAVA;
let home = [env.KARYAVALI_JAVA_HOME, env.JAVA_HOME].find(okHome);
if (!home && javaMajor('java') < MIN_JAVA) home = candidateHomes().find(okHome);
if (home) {
  env.JAVA_HOME = home;
  env.PATH = `${path.join(home, 'bin')}${path.delimiter}${env.PATH ?? ''}`;
  console.error(`[firebase.mjs] Using Java from ${home}`);
} else if (javaMajor('java') < MIN_JAVA) {
  console.error(
    `[firebase.mjs] Warning: no Java ${MIN_JAVA}+ found. The emulators need it. Install JDK 21 or set KARYAVALI_JAVA_HOME.`,
  );
}

// Windows: the JDK creates AF_UNIX sockets for NIO pipes in the temp folder.
// Under 8.3 short temp paths that fails with "Unable to establish loopback
// connection" and the Firestore emulator dies. Use a folder in this package.
if (isWin) {
  const sockDir = path.join(functionsDir, '.tmp');
  mkdirSync(sockDir, { recursive: true });
  if (!(env.JAVA_TOOL_OPTIONS ?? '').includes('jdk.net.unixdomain.tmpdir')) {
    env.JAVA_TOOL_OPTIONS =
      `${env.JAVA_TOOL_OPTIONS ?? ''} -Djdk.net.unixdomain.tmpdir=${sockDir}`.trim();
  }
}

// Emulator-only secret for demo projects. Must match TEST_PHONE_HMAC_SECRET in src/config.ts.
const projectIdx = args.indexOf('--project');
const project = projectIdx >= 0 ? args[projectIdx + 1] : undefined;
if (project?.startsWith('demo-')) {
  writeFileSync(
    path.join(functionsDir, '.secret.local'),
    'PHONE_HMAC_SECRET=karyavali-emulator-test-secret-not-for-production\n',
  );
}

// Storage rules read Firestore (attachments). firebase-tools grants the role that needs only when
// it can prompt, so a deploy from a script would leave every attachment refused (403).
const target = resolveProject(args, readFirebaserc());
if (deploysStorage(args) && !target.startsWith('demo-')) {
  const state = checkStorageRulesIam(target);
  if (state === 'missing') {
    console.error(
      `[firebase.mjs] ${target}: the Cloud Storage service agent lacks ${CROSS_SERVICE_ROLE}, so ` +
        `storage rules cannot read Firestore and every attachment upload and download is refused.\n` +
        `Grant it first (from the repo root): ${fixCommand(target)}`,
    );
    process.exit(1);
  }
  if (state === 'unknown')
    console.error(
      `[firebase.mjs] Warning: could not check ${CROSS_SERVICE_ROLE} on ${target} (gcloud). ` +
        `If attachments answer 403, run: ${fixCommand(target)}`,
    );
}

// Give the Functions emulator / deploy more than 10 s to load the code on a busy machine.
env.FUNCTIONS_DISCOVERY_TIMEOUT ??= '60';

const require = createRequire(import.meta.url);
const cli = require.resolve('firebase-tools/lib/bin/firebase.js');
const child = spawn(process.execPath, [cli, ...args], { stdio: 'inherit', env });
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
