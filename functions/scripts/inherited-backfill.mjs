#!/usr/bin/env node
/**
 * KD-77 one-time backfill (src/tasks/inherited-backfill.ts): `inheritedIds` on existing subtasks, so
 * someone assigned to a task sees all its subtasks. Safe to run twice; it only writes lists that
 * differ.
 *
 *   node scripts/inherited-backfill.mjs --project karyavali-dev            # dry run: counts only
 *   node scripts/inherited-backfill.mjs --project karyavali-dev --write    # writes the lists
 *   [--verbose]  also list each subtask it would write (document path and number of people)
 *
 * Run from functions/, after the rules, indexes and functions of KD-77 are deployed to that project
 * and before the app that reads the field. Credentials: Application Default Credentials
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
const outfile = path.join(outDir, 'inherited-backfill.cjs');
await build({
  entryPoints: [path.join(here, 'src/tasks/inherited-backfill.ts')],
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
const { backfillInherited } = require(outfile);

initializeApp(
  emulator ? { projectId: project } : { credential: applicationDefault(), projectId: project },
);
console.log(
  `KD-77 people above each subtask on ${project}${emulator ? ' (emulator)' : ''}, ${write ? 'WRITE' : 'dry run'}`,
);
const counts = await backfillInherited(getFirestore(), {
  write,
  log: flag('--verbose') ? (line) => console.log(`  ${line}`) : undefined,
});
console.log(
  [
    `projects ${counts.projects}`,
    `tasks ${counts.tasks}`,
    `subtasks ${counts.subtasks}`,
    `with people above ${counts.withPeople}`,
    `to write ${counts.todo}`,
    `written ${counts.written}`,
    `skipped (right meanwhile) ${counts.skipped}`,
  ].join(' · '),
);
if (!write && counts.todo) console.log('Dry run. Add --write to store the lists counted above.');
