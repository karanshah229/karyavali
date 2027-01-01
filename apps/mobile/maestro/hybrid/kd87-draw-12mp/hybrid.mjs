/**
 * Memory, time and size of marks on a 12-megapixel photo (KD-87 slice 3). Puts the test photo
 * (scripts/test-tools/marks-photo.mjs) in the gallery, adds it to a task with a block on it, and
 * meanwhile reads the app's memory. Reports the highest value, and what the app logged: the size it
 * drew at, the time, and how large the PNG was that react-native-svg handed over.
 * Sharpness, and that nothing is left under the block, need the saved file: see scripts/marks-photo.mjs.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { adbBin, APP_ID, maestroDir } from '../../../scripts/test-tools/adb.mjs';
import { makePhoto } from '../../../scripts/test-tools/marks-photo.mjs';

const ON_PHONE = '/sdcard/Pictures/kd87-12mp.jpg';
/** More than this on top of an idle app would be a risk on phones with little memory. */
const MOST_MB = 400;

export default {
  name: 'KD-87 - Marks on a 12-megapixel photo (memory, time)',
  tags: ['attachments', 'large-photo'],
  emulatorOnly: false,
  async run(ctx) {
    const out = join(maestroDir, 'artifacts', 'kd87-draw-12mp');
    mkdirSync(out, { recursive: true });
    const photo = join(out, 'photo.jpg');
    writeFileSync(photo, await makePhoto());
    ctx.adb.run(['push', photo, ON_PHONE]);
    ctx.adb.shell(
      `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${ON_PHONE}`,
    );
    await ctx.sleep(2000);

    const since = ctx.adb.shell('date', "+'%m-%d %H:%M:%S.000'").replace(/'/g, '');
    const samples = [];
    let sampling = true;
    const sample = () =>
      new Promise((done) => {
        execFile(
          adbBin(),
          ['-s', ctx.device, 'shell', 'dumpsys', 'meminfo', APP_ID],
          { timeout: 10_000 },
          (_error, stdout) => {
            const kb = Number(String(stdout).match(/TOTAL(?: PSS)?:?\s+(\d+)/)?.[1]);
            if (kb) samples.push(Math.round(kb / 1024));
            done();
          },
        );
      });
    const sampler = (async () => {
      while (sampling) {
        await sample();
        await ctx.sleep(300);
      }
    })();
    try {
      await ctx.maestro('01-hide.yaml');
    } finally {
      sampling = false;
      await sampler;
      ctx.adb.shell('rm', '-f', ON_PHONE);
    }

    const log = ctx.adb.run(['logcat', '-d', '-v', 'time', '-T', since, '-s', 'ReactNativeJS:I']);
    const lines = (log.stdout ?? '').split(/\r?\n/).filter((l) => l.includes('[karyavali] marks'));
    ctx.log(lines.join('\n') || 'no "[karyavali] marks" line in the log');
    if (samples.length === 0) throw new Error('no memory readings');
    const [least, most] = [Math.min(...samples), Math.max(...samples)];
    ctx.log(`memory: ${least} to ${most} MB in ${samples.length} readings`);
    ctx.log(`the photo: ${photo}`);
    if (!lines.some((l) => / marks (1600x1200|1200x1600):/.test(l)))
      throw new Error('the marks were not drawn at the size that is saved');
    if (most - least > MOST_MB) throw new Error(`memory grew by ${most - least} MB`);
  },
};
