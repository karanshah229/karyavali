/**
 * Import a small CSV (P13, ux-spec 12B.14), emulator only: the system document picker is another
 * app's window, so it is only driven on the emulator. fixtures/import-small.csv is pushed to
 * Download; in the picker the hybrid taps that file by name (opening the "Downloads" root from the
 * roots drawer first when it is not listed). Then the wizard runs to the end.
 */
import { join } from 'node:path';

import {
  backToApp,
  evidence,
  pushMedia,
  tapId,
  tapWhere,
  textOrDesc,
  waitApp,
  waitForeign,
} from '../_lib/system-ui.mjs';

const FILE = 'karyavali-import-small.csv';

export default {
  name: 'M4 - Import a CSV into a new project',
  tags: ['m4', 'import'],
  emulatorOnly: true,
  async run(ctx) {
    pushMedia(
      ctx,
      join(ctx.dir, '..', '..', 'fixtures', 'import-small.csv'),
      `/sdcard/Download/${FILE}`,
    );
    await ctx.maestro('01-open-import.yaml');
    await tapId(ctx, 'import\.choose-file');
    const win = await waitForeign(ctx, 20000);
    ctx.log(`document picker window: ${win}`);
    evidence(ctx, 'm4-import', 'document-picker');
    if (!/documentsui|DocumentsActivity|PickActivity/i.test(win)) {
      await backToApp(ctx);
      throw new Error(`expected the document picker, focused window is "${win}"`);
    }
    const byName = textOrDesc(new RegExp(`^${FILE.replace('.', '\.')}$`));
    let ok = await tapWhere(ctx, byName, 5000);
    if (!ok) {
      // Roots drawer → Downloads.
      await tapWhere(ctx, textOrDesc(/^Show roots$/i), 5000);
      await ctx.sleep(1000);
      await tapWhere(ctx, textOrDesc(/^Downloads?$/), 5000);
      await ctx.sleep(1500);
      ok = await tapWhere(ctx, byName, 10000);
    }
    if (!ok || !(await waitApp(ctx, 15000))) {
      evidence(ctx, 'm4-import', 'document-picker-stuck');
      await backToApp(ctx);
      throw new Error(`could not pick ${FILE} in the document picker`);
    }
    await ctx.maestro('02-wizard.yaml');
  },
};
