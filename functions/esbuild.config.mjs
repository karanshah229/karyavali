// Bundles src/ into lib/index.js. packages/shared is inlined (deploy uploads
// only functions/, so there must be no link outside it); npm dependencies stay
// external and are installed by Cloud Build from package.json.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.join(here, 'package.json'), 'utf8'));

await build({
  entryPoints: [path.join(here, 'src/index.ts')],
  outfile: path.join(here, 'lib/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  external: Object.keys(pkg.dependencies ?? {}).flatMap((d) => [d, `${d}/*`]),
  alias: { '@karyavali/shared': path.join(here, '../packages/shared/src/index.ts') },
  logLevel: 'info',
});
