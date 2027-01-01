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
/** More than this on top of the open preview would be a risk on phones with little memory. */
const MOST_MB = 400;
/** The time in a logcat or `date` line, in seconds of the day. */
const secondsOf = (line) => {
  const [, h, m, s] = String(line).match(/(\d\d):(\d\d):(\d\d(?:\.\d+)?)/) ?? [];
  return h === undefined ? null : Number(h) * 3600 + Number(m) * 60 + Number(s);
};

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
          // With the phone's own time, to compare with its log.
          ['-s', ctx.device, 'shell', `date +%H:%M:%S.%N; dumpsys meminfo ${APP_ID}`],
          { timeout: 10_000 },
          (_error, stdout) => {
            const kb = Number(String(stdout).match(/TOTAL(?: PSS)?:?\s+(\d+)/)?.[1]);
            if (kb) samples.push({ at: secondsOf(stdout), mb: Math.round(kb / 1024) });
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
    writeFileSync(join(out, 'memory.json'), JSON.stringify(samples));
    ctx.log(`the photo: ${photo}`);
    if (!lines.some((l) => / marks (1600x1200|1200x1600):/.test(l)))
      throw new Error('the marks were not drawn at the size that is saved');
    // Before: the preview with the photo open. During: from "Add" until the file is made smaller.
    const drawn = secondsOf(lines[0]);
    const between = (from, to) =>
      samples.filter(({ at }) => at >= drawn + from && at <= drawn + to).map(({ mb }) => mb);
    const [before, during] = [between(-12, -2), between(-2, 8)];
    if (before.length === 0 || during.length === 0) throw new Error('no readings around "Add"');
    const [open, most] = [Math.max(...before), Math.max(...during)];
    ctx.log(`memory: ${open} MB with the preview open, at most ${most} MB while it was saved`);
    if (most - open > MOST_MB) throw new Error(`memory grew by ${most - open} MB`);
  },
};
