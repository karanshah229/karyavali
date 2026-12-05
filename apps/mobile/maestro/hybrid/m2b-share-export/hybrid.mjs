/**
 * Share on WhatsApp (T11, ux-spec 12.6) and Export (P12, 12B.13): both end in another app's
 * window, which is only ever closed with Back (nothing is sent or saved there).
 *   1. T3 → Share → T11 → primary button (adb tap): WhatsApp's chat picker when installed,
 *      otherwise the system share sheet. Screenshot, Back.
 *   2. J5 → Export project… → CSV → Export → file row → "Share…" (adb tap) → share sheet, Back.
 */
import { APP_RE, SHARE_RE, focused, openAndBackOut } from '../_lib/system-ui.mjs';

export default {
  name: 'M2b/M4 - WhatsApp share and export open, backed out',
  tags: ['m2b', 'm4', 'share'],
  emulatorOnly: false,
  async run(ctx) {
    const failures = [];
    const part = async (fn) => {
      try {
        await fn();
      } catch (e) {
        failures.push(e.message);
      }
    };
    const whatsapp = /package:com\.whatsapp(\.w4b)?$/m.test(
      ctx.adb.shell('pm', 'list', 'packages', 'com.whatsapp'),
    );
    ctx.log(`WhatsApp installed: ${whatsapp}`);
    await part(async () => {
      await ctx.maestro('01-open-share.yaml');
      await openAndBackOut(
        ctx,
        'share\.send',
        whatsapp ? /com\.whatsapp/ : SHARE_RE,
        'm2b-share-sheets',
        whatsapp ? 'whatsapp' : 'share-system',
      );
    });
    await part(async () => {
      if (!APP_RE.test(focused(ctx.adb))) throw new Error('app not in front before export');
      await ctx.maestro('02-open-export.yaml');
      await openAndBackOut(ctx, 'export\.share', SHARE_RE, 'm2b-share-sheets', 'export-share');
    });
    await part(() => ctx.maestro('03-cleanup.yaml'));
    if (failures.length) throw new Error(failures.join(' || '));
  },
};
