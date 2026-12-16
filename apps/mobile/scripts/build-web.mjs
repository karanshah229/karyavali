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
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// Page details Expo's template leaves out: description, theme colours, no zoom lock.
const index = path.join(root, out, 'index.html');
const html = readFileSync(index, 'utf8').replace(
  '</head>',
  [
    '<meta name="description" content="Plan tasks and share them with the people you know.">',
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#FFFFFF">',
    '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0A0A0A">',
    '</head>',
  ].join(''),
);
writeFileSync(index, html);
if (!html.includes('name="description"')) {
  log('index.html has no </head>; the page details were not added.');
  process.exit(1);
}
log(`Web app for karyavali-${appEnv}: ${path.join(root, out)}`);
