#!/usr/bin/env node
/**
 * KD-85 one-time clean-up (src/collab/deleted-relations-backfill.ts): relations that exist already
 * with a deleted task are switched off (a restore brings them back); those with a task that is not
 * there any more go. Safe to run twice; it only writes relations that are wrong.
 *
 *   node scripts/deleted-relations.mjs --project karyavali-dev            # dry run: counts only
 *   node scripts/deleted-relations.mjs --project karyavali-dev --write    # writes them
 *   [--verbose]  also list each pair of tasks (project and task ids)
 *
 * Run from functions/, AFTER onTaskWrite and onRelationWrite of KD-85 are deployed to that project:
 * the older onRelationWrite would record each as removed by a person, for good. Credentials:
 * Application Default Credentials (`gcloud auth application-default login`) for an account with
 * access to the project; the project id is passed explicitly and no global gcloud or firebase
 * config is read or changed. With FIRESTORE_EMULATOR_HOST set it runs against the emulator
 * (demo-* projects only).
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
const outfile = path.join(outDir, 'deleted-relations.cjs');
await build({
  entryPoints: [path.join(here, 'src/collab/deleted-relations-backfill.ts')],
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
const { cleanDeletedRelations } = require(outfile);

initializeApp(
  emulator ? { projectId: project } : { credential: applicationDefault(), projectId: project },
);
console.log(
  `KD-85 relations with a deleted task on ${project}${emulator ? ' (emulator)' : ''}, ${write ? 'WRITE' : 'dry run'}`,
);
const counts = await cleanDeletedRelations(getFirestore(), {
  write,
  log: flag('--verbose') ? (line) => console.log(`  ${line}`) : undefined,
});
console.log(
  [
    `tasks ${counts.tasks}`,
    `relation docs ${counts.relations}`,
    `with a deleted task, to switch ${counts.todo}`,
    `with a task not there, to drop ${counts.orphans}`,
    `written ${counts.written}`,
    `skipped (right meanwhile) ${counts.skipped}`,
  ].join(' · '),
);
if (!write && counts.todo + counts.orphans)
  console.log('Dry run. Add --write to change the relations counted above.');
