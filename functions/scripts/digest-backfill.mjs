#!/usr/bin/env node
/**
 * KD-42 one-time backfill of people/{pid}.digestNextAt (src/notify/digest-backfill.ts): the daily
 * summary is on by default now, so everyone active who never touched the switch gets their first
 * summary on the next local morning. Explicit off (and explicit on) is left alone. Idempotent.
 *
 *   node scripts/digest-backfill.mjs --project karyavali-dev            # dry run: counts only
 *   node scripts/digest-backfill.mjs --project karyavali-dev --write    # writes digestNextAt
 *   [--verbose]  also list each person it would schedule (id and time)
 *
 * Run from functions/, after the functions that read the new default are deployed to that
 * project (the old sendDigest would remove what this writes). Credentials: Application Default
 * Credentials (`gcloud auth application-default login`) for an account with access to the
 * project; the project id is passed explicitly and no global gcloud or firebase config is read or
 * changed. With FIRESTORE_EMULATOR_HOST set it runs against the emulator (demo-* projects only).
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
const outfile = path.join(outDir, 'digest-backfill.cjs');
await build({
  entryPoints: [path.join(here, 'src/notify/digest-backfill.ts')],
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
const { backfillDigest } = require(outfile);

initializeApp(
  emulator ? { projectId: project } : { credential: applicationDefault(), projectId: project },
);
const now = Date.now();
console.log(
  `KD-42 digest backfill on ${project}${emulator ? ' (emulator)' : ''}, ${write ? 'WRITE' : 'dry run'}, now ${new Date(now).toISOString()}`,
);
const counts = await backfillDigest(getFirestore(), now, {
  write,
  log: flag('--verbose') ? (line) => console.log(`  ${line}`) : undefined,
});
console.log(
  [
    `people ${counts.people}`,
    `dormant ${counts.dormant}`,
    `explicit off ${counts.off}`,
    `explicit on ${counts.on}`,
    `already scheduled ${counts.scheduled}`,
    `to schedule ${counts.todo}`,
    `written ${counts.written}`,
    `skipped (changed meanwhile) ${counts.skipped}`,
  ].join(' · '),
);
if (!write && counts.todo)
  console.log('Dry run. Add --write to schedule the people counted above.');
