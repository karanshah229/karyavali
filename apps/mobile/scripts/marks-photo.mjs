#!/usr/bin/env node
/**
 * The 12-megapixel test photo for marks (KD-87 slice 3):
 *
 *   node scripts/marks-photo.mjs make photo.jpg            writes the photo
 *   node scripts/marks-photo.mjs check photo.jpg made.jpg  checks what the app saved of it, with
 *                                                          only "Hide" › "Add block" on it: size,
 *                                                          sharpness, and nothing left under the block
 *
 * On the phone: `npm run e2e -- --hybrid kd87-draw-12mp` puts the photo in the gallery, adds it with a
 * block and measures memory and time. Then "Save to device" in the viewer, pull the file, `check`.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { checkPhoto, makePhoto } from './test-tools/marks-photo.mjs';

const [what, photo, made] = process.argv.slice(2);
if (what === 'make' && photo) {
  writeFileSync(photo, await makePhoto());
  console.log(`Written: ${photo}`);
} else if (what === 'check' && photo && made) {
  const { problems, ...found } = await checkPhoto(readFileSync(photo), readFileSync(made));
  console.log(found);
  for (const problem of problems) console.log(`Problem: ${problem}`);
  process.exitCode = problems.length ? 1 : 0;
} else {
  console.log('Usage: marks-photo.mjs make <photo.jpg> | check <photo.jpg> <made.jpg>');
  process.exitCode = 2;
}
