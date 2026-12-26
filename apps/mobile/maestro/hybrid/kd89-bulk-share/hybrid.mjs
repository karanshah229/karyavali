/**
 * KD-89, Share on WhatsApp for several tasks: the first person's chat really opens in WhatsApp and
 * is closed with Back (nothing is sent), then the app offers the next person and History has the
 * share. Needs WhatsApp on the device; without it there is no list of people to go through.
 */
import { openAndBackOut } from '../_lib/system-ui.mjs';

export default {
  name: 'KD-89 - Several tasks on WhatsApp, one chat after the other',
  tags: ['m2b', 'share'],
  emulatorOnly: false,
  async run(ctx) {
    if (
      !/package:com\.whatsapp(\.w4b)?$/m.test(
        ctx.adb.shell('pm', 'list', 'packages', 'com.whatsapp'),
      )
    ) {
      ctx.log('WhatsApp is not installed: nothing checked');
      return;
    }
    await ctx.maestro('01-open-list.yaml');
    await openAndBackOut(ctx, 'share\\.send', /com\.whatsapp/, 'kd89-bulk-share', 'whatsapp');
    await ctx.maestro('02-next.yaml');
  },
};
