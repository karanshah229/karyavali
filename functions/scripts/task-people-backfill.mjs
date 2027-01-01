#!/usr/bin/env node
/**
 * KD-103, once (src/collab/task-people-backfill.ts): everyone who has a task in a project is in it with
 * "Own tasks only" from now on. Safe to run twice; who was removed meanwhile stays out.
 *
 *   node scripts/task-people-backfill.mjs --project karyavali-dev                  # dry run: counts only
 *   node scripts/task-people-backfill.mjs --project karyavali-dev --write          # adds them
 *   node scripts/task-people-backfill.mjs --project karyavali-dev --undo           # dry run of the undo
 *   node scripts/task-people-backfill.mjs --project karyavali-dev --undo --write   # takes them out again
 *   [--verbose]  also list who, as "project id + person id" (ids only, no names)
 *
 * Run from functions/, after the index and functions of KD-103 are deployed to that project and before
 * the app of KD-103. The undo goes by the mark `via: 'backfill'` on each document. Credentials:
 * Application Default Credentials (`gcloud auth application-default login`) for an account with access
 * to the project; the project id is passed explicitly and no global gcloud or firebase config is read or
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
const undo = flag('--undo');

const outDir = path.join(here, '.tmp');
mkdirSync(outDir, { recursive: true });
const outfile = path.join(outDir, 'task-people-backfill.cjs');
await build({
  entryPoints: [path.join(here, 'src/collab/task-people-backfill.ts')],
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
const { backfillTaskPeople, undoTaskPeople } = require(outfile);

initializeApp(
  emulator ? { projectId: project } : { credential: applicationDefault(), projectId: project },
);
console.log(
  `KD-103 ${undo ? 'take out again' : 'add'} people with own tasks only on ${project}${emulator ? ' (emulator)' : ''}, ${write ? 'WRITE' : 'dry run'}`,
);
const counts = await (undo ? undoTaskPeople : backfillTaskPeople)(getFirestore(), {
  write,
  log: flag('--verbose') ? (line) => console.log(`  ${line}`) : undefined,
});
console.log(
  [
    `projects ${counts.projects}`,
    `with people to ${undo ? 'take out' : 'add'} ${counts.withPeople}`,
    `people ${counts.todo}`,
    `written ${counts.written}`,
    `skipped (changed meanwhile) ${counts.skipped}`,
  ].join(' · '),
);
if (!write && counts.todo) console.log('Dry run. Add --write to do what is counted above.');
