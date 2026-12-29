// Bundles src/ into lib/index.js. packages/shared is inlined (deploy uploads
// only functions/, so there must be no link outside it).
//
// The npm packages are inlined too (KD-95): a new instance spends most of its start
// loading them, and reading one file is much faster than reading thousands. They
// stay in package.json, because `firebase deploy` runs firebase-functions from
// node_modules to list the functions.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: [path.join(here, 'src/index.ts')],
  outfile: path.join(here, 'lib/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  // Smaller, so faster to load; names stay readable in the logs.
  minifySyntax: true,
  minifyWhitespace: true,
  keepNames: true,
  alias: { '@karyavali/shared': path.join(here, '../packages/shared/src/index.ts') },
  logLevel: 'info',
});
