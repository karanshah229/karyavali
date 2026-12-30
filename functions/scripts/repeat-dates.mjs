#!/usr/bin/env node
/**
 * KD-86, once (src/tasks/repeat-dates.ts): takes the due date off every repeating task, and from then
 * on the server takes off one that an older app sets. Prints counts only. Safe to run twice.
 *
 *   node scripts/repeat-dates.mjs --project karyavali-dev                  # dry run: counts only
 *   node scripts/repeat-dates.mjs --project karyavali-dev --write          # removes the dates
 *   node scripts/repeat-dates.mjs --project karyavali-dev --undo           # dry run of the undo
 *   node scripts/repeat-dates.mjs --project karyavali-dev --undo --write   # puts them back
 *
 * Run from functions/, after the index and functions of KD-86 are deployed to that project (older
 * functions stop the repeat of a task without a due date) and with the app that shows repeats without
 * one. Credentials: Application Default Credentials (`gcloud auth application-default login`) for an
 * account with access to the project; the project id is passed explicitly and no global gcloud or
 * firebase config is read or changed. With FIRESTORE_EMULATOR_HOST set it runs against the emulator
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
const undo = flag('--undo');

const outDir = path.join(here, '.tmp');
mkdirSync(outDir, { recursive: true });
const outfile = path.join(outDir, 'repeat-dates.cjs');
await build({
  entryPoints: [path.join(here, 'src/tasks/repeat-dates.ts')],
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
const { removeRepeatDates, restoreRepeatDates } = require(outfile);

initializeApp(
  emulator ? { projectId: project } : { credential: applicationDefault(), projectId: project },
);
console.log(
  `KD-86 ${undo ? 'put back' : 'remove'} the due dates of repeating tasks on ${project}${emulator ? ' (emulator)' : ''}, ${write ? 'WRITE' : 'dry run'}`,
);
const run = undo ? restoreRepeatDates : removeRepeatDates;
const counts = await run(getFirestore(), Date.now(), { write });
const words = {
  repeating: 'tasks with a repeat',
  spent: 'next one exists or last one',
  finished: 'finished, left alone',
  noDate: 'no due date',
  unreadable: 'unreadable repeat, left alone',
  saved: 'old dates kept',
  left: 'finished, stopped or dated since, left alone',
  todo: undo ? 'to put back' : 'to remove',
  written: 'written',
};
console.log(
  Object.entries(counts)
    .map(([k, n]) => `${words[k]} ${n}`)
    .join(' · '),
);
if (!write && counts.todo) console.log('Dry run. Add --write to do what is counted above.');
