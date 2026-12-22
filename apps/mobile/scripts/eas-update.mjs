// Publishes an over-the-air update (EAS Update) for Android to one channel, with the matching
// APP_ENV, so a prod update never carries dev config.
//
//   npm run update:dev  -- --message "what changed"    channel dev  (EAS environment preview)
//   npm run update:prod -- --message "what changed"    channel prod (EAS environment production)
//
// `eas update` bundles the JavaScript on this machine and bakes app.config.ts into the update
// (extra.appEnv picks the Firebase project in JS), and app.config.ts defaults to dev. Never run
// plain `eas update` for prod. Extra arguments go to `eas update` as they are.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGETS = {
  dev: { appEnv: 'dev', channel: 'dev', environment: 'preview' },
  prod: { appEnv: 'prod', channel: 'prod', environment: 'production' },
};

const [target, ...rest] = process.argv.slice(2);
const config = TARGETS[target];
if (!config) {
  console.error('[eas-update] usage: node scripts/eas-update.mjs dev|prod [eas update arguments]');
  process.exit(1);
}
if (process.env.APP_ENV && process.env.APP_ENV !== config.appEnv) {
  console.error(`[eas-update] APP_ENV=${process.env.APP_ENV} conflicts with "${target}".`);
  process.exit(1);
}
const owned = ['--channel', '--branch', '--environment', '--platform', '-p'];
if (rest.some((arg) => owned.includes(arg.split('=')[0]))) {
  console.error(`[eas-update] ${owned.join(', ')} are set by this script.`);
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The local eas-cli, run with this Node (no shell, so arguments with spaces stay whole).
const easCli = path.join(root, 'node_modules', 'eas-cli', 'bin', 'run');
const args = [
  'update',
  '--channel',
  config.channel,
  '--environment',
  config.environment,
  '--platform',
  'android',
  ...rest,
];
console.log(`[eas-update] APP_ENV=${config.appEnv} eas ${args.join(' ')}`);
const result = spawnSync(process.execPath, [easCli, ...args], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, APP_ENV: config.appEnv },
});
process.exit(result.status ?? 1);
