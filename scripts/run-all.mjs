#!/usr/bin/env node
// Runs npm scripts in each sub-project (apps/mobile, functions, packages/shared).
// A project is skipped when its folder or the script does not exist yet, so the
// root commands work while the repo is still being scaffolded.
//
//   node scripts/run-all.mjs lint typecheck test       # several scripts, in order
//   node scripts/run-all.mjs test --only functions     # one project
//   node scripts/run-all.mjs install                   # npm ci (or npm install) in each project
//   node scripts/run-all.mjs test --keep-going         # don't stop at the first failure
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECTS = ['packages/shared', 'functions', 'apps/mobile'];

const argv = process.argv.slice(2);
const scripts = [];
let only;
let keepGoing = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--only') only = argv[++i].split(',');
  else if (argv[i] === '--keep-going') keepGoing = true;
  else scripts.push(argv[i]);
}
if (!scripts.length) {
  console.error('Usage: node scripts/run-all.mjs <script...> [--only a,b] [--keep-going]');
  process.exit(1);
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const results = [];

function run(cwd, args) {
  const r = spawnSync(npm, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  return r.status === 0;
}

outer: for (const script of scripts) {
  for (const rel of PROJECTS) {
    if (only && !only.some((o) => rel === o || rel.endsWith(`/${o}`) || path.basename(rel) === o))
      continue;
    const dir = path.join(root, rel);
    const pkgPath = path.join(dir, 'package.json');
    if (!existsSync(pkgPath)) {
      results.push([rel, script, 'skipped (no project)']);
      continue;
    }
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    let args;
    if (script === 'install') {
      args = existsSync(path.join(dir, 'package-lock.json')) ? ['ci'] : ['install'];
    } else if (pkg.scripts?.[script]) {
      if (!existsSync(path.join(dir, 'node_modules'))) {
        console.error(
          `\n${rel}: node_modules missing. Run "npm run install:all" (or npm install in ${rel}).`,
        );
        results.push([rel, script, 'FAILED (not installed)']);
        if (!keepGoing) break outer;
        continue;
      }
      args = ['run', script];
    } else {
      results.push([rel, script, 'skipped (no script)']);
      continue;
    }
    console.log(`\n=== ${rel}: npm ${args.join(' ')} ===`);
    const t = Date.now();
    const ok = run(dir, args);
    results.push([
      rel,
      script,
      `${ok ? 'ok' : 'FAILED'} (${((Date.now() - t) / 1000).toFixed(1)}s)`,
    ]);
    if (!ok && !keepGoing) break outer;
  }
}

console.log('\nSummary');
for (const [rel, script, status] of results) {
  console.log(`  ${script.padEnd(18)} ${rel.padEnd(16)} ${status}`);
}
process.exit(results.some(([, , s]) => s.startsWith('FAILED')) ? 1 : 0);
