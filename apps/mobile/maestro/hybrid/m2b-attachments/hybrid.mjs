/**
 * Attachments and cover (ux-spec 12.4.5, 12.9), emulator only: the system photo picker is another
 * app's window, so it is only driven on the emulator, where the pushed test photo is the only one.
 *   1. T3 → Add details → Attachment → "Choose photos" (adb tap on our menu item).
 *   2. Photo picker: tap the test photo, then the picker's "Add"/"Done" button when it shows one.
 *   3. The preview (KD-87): Add. Back in T3: upload, tile, "Set as cover", T14 viewer, Delete.
 * The camera path is not driven (it needs the shutter and an OK in the camera app).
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

export default {
  name: 'M2b - Attachments: photo, cover, viewer, delete',
  tags: ['m2b', 'attachments'],
  emulatorOnly: true,
  async run(ctx) {
    pushMedia(
      ctx,
      join(ctx.dir, '..', '..', 'fixtures', 'test-photo.png'),
      '/sdcard/Pictures/karyavali-e2e-photo.png',
    );
    await ctx.maestro('01-open-add.yaml');
    await tapId(ctx, 'task\.attachment-add-photos');
    const win = await waitForeign(ctx, 20000);
    ctx.log(`picker window: ${win}`);
    evidence(ctx, 'm2b-attachments', 'photo-picker');
    if (!/photopicker|providers\.media|PhotoPicker|documentsui/i.test(win)) {
      await backToApp(ctx);
      throw new Error(`expected the system photo picker, focused window is "${win}"`);
    }
    // First photo tile (the picker lists newest first; the test photo is the only one).
    const picked = await tapWhere(
      ctx,
      (n) =>
        /^(Photo|Image)\b/i.test(n.attrs['content-desc'] ?? '') &&
        !/com\.karyavali\.app/.test(n.attrs.package ?? ''),
      15000,
    );
    if (!picked) {
      evidence(ctx, 'm2b-attachments', 'photo-picker-no-photo');
      await backToApp(ctx);
      throw new Error('no photo in the picker');
    }
    if (!(await waitApp(ctx, 4000))) {
      // Multi-select: the picker's own "Add" button.
      await tapWhere(ctx, textOrDesc(/^(Add|Add \(1\)|Done|Select)$/i), 8000);
      if (!(await waitApp(ctx, 15000))) {
        evidence(ctx, 'm2b-attachments', 'photo-picker-stuck');
        await backToApp(ctx);
        throw new Error('picker did not return to the app');
      }
    }
    await ctx.maestro('02-tile-cover-viewer-delete.yaml');
  },
};
