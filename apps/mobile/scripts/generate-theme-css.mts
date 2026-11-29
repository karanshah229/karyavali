// Regenerates global.css from src/theme/tokens.ts. Run with `npm run theme:css`
// (Node >= 22.18 strips the TypeScript types natively).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildThemeCss } from '../src/theme/css.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
writeFileSync(path.join(root, 'global.css'), buildThemeCss());
console.log('Wrote global.css');
