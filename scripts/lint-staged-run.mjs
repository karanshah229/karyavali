#!/usr/bin/env node
// Helper for lint-staged: runs a sub-project's own prettier or eslint with that
// project as the working directory, so its config, plugins and ignore files apply.
//
//   node scripts/lint-staged-run.mjs <projectDir> <prettier|eslint> <file...>
// Falls back to the root prettier when the project has none installed; skips
// eslint when the project has none installed.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [projectRel, tool, ...files] = process.argv.slice(2);
const projectDir = path.resolve(root, projectRel);

function resolveBin(fromDir, pkg, binRel) {
  try {
    const pkgJson = createRequire(path.join(fromDir, 'noop.js')).resolve(`${pkg}/package.json`, {
      paths: [fromDir],
    });
    // Resolution walks up to the root node_modules too. That is fine: the root only
    // has prettier (a valid fallback), never eslint.
    return path.join(path.dirname(pkgJson), binRel);
  } catch {
    return null;
  }
}

let bin;
let args;
if (tool === 'prettier') {
  bin =
    resolveBin(projectDir, 'prettier', 'bin/prettier.cjs') ??
    resolveBin(root, 'prettier', 'bin/prettier.cjs');
  args = ['--write', '--ignore-unknown'];
} else if (tool === 'eslint') {
  bin = resolveBin(projectDir, 'eslint', 'bin/eslint.js');
  args = ['--fix', '--no-warn-ignored', '--max-warnings=0'];
} else {
  console.error(`unknown tool ${tool}`);
  process.exit(1);
}

if (!bin) {
  console.log(`[lint-staged] ${projectRel}: ${tool} not installed, skipping`);
  process.exit(0);
}

const rel = files.map((f) => path.relative(projectDir, path.resolve(root, f)));
const r = spawnSync(process.execPath, [bin, ...args, ...rel], {
  cwd: projectDir,
  stdio: 'inherit',
});
process.exit(r.status ?? 1);
