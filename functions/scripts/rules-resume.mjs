#!/usr/bin/env node
/**
 * KD-56 one-time script (src/automation/resume-paused.ts): rules no longer pause for running often,
 * so rules paused with "it ran too often" are switched back on. Rules the Owner turned off and rules
 * paused for another reason are left alone. Safe to run twice.
 *
 *   node scripts/rules-resume.mjs --project karyavali-dev            # dry run: counts only
 *   node scripts/rules-resume.mjs --project karyavali-dev --write    # switches the rules on
 *   [--verbose]  also list each rule it would switch on (document path)
 *
 * Run from functions/, after the functions without the limit are deployed to that project (the old
 * ones would pause a busy rule again). Credentials: Application Default Credentials
 * (`gcloud auth application-default login`) for an account with access to the project; the project
 * id is passed explicitly and no global gcloud or firebase config is read or changed. With
 * FIRESTORE_EMULATOR_HOST set it runs against the emulator (demo-* projects only).
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = ['karyavali-dev', 'karyavali-prod'];

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const at = args.indexOf('--project');
const project = at >= 0 ? args[at + 1] : undefined;
const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
if (!project || !(emulator ? project.startsWith('demo-') : ALLOWED.includes(project))) {
  console.error(
    `Pass --project ${ALLOWED.join(' | ')} (or a demo-* project with FIRESTORE_EMULATOR_HOST).`,
  );
  process.exit(2);
}
const write = flag('--write');

const outDir = path.join(here, '.tmp');
mkdirSync(outDir, { recursive: true });
const outfile = path.join(outDir, 'rules-resume.cjs');
await build({
  entryPoints: [path.join(here, 'src/automation/resume-paused.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['firebase-admin', 'firebase-admin/*', 'firebase-functions', 'firebase-functions/*'],
  alias: { '@karyavali/shared': path.join(here, '../packages/shared/src/index.ts') },
  logLevel: 'warning',
});

const require = createRequire(path.join(here, 'package.json'));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { resumePausedRules } = require(outfile);

initializeApp(
  emulator ? { projectId: project } : { credential: applicationDefault(), projectId: project },
);
console.log(
  `KD-56 rules paused with too_often on ${project}${emulator ? ' (emulator)' : ''}, ${write ? 'WRITE' : 'dry run'}`,
);
const counts = await resumePausedRules(getFirestore(), {
  write,
  log: flag('--verbose') ? (line) => console.log(`  ${line}`) : undefined,
});
console.log(
  [
    `projects ${counts.projects}`,
    `rules ${counts.rules}`,
    `on ${counts.on}`,
    `turned off ${counts.off}`,
    `paused for another reason ${counts.otherPause}`,
    `to switch on ${counts.todo}`,
    `written ${counts.written}`,
    `skipped (changed meanwhile) ${counts.skipped}`,
  ].join(' · '),
);
if (!write && counts.todo)
  console.log('Dry run. Add --write to switch on the rules counted above.');
