/**
 * Invites through the system share sheet (ux-spec 12.4.3, 12.10, 12.13), never sent:
 *   1. J12: "Not Joined Contact" (test user 5, never signs in) added as a pending Member; row
 *      menu → "Send invite" opens the system share sheet.
 *   2. T3: a task assigned to the same person shows the invite banner; "Send invite" opens it too.
 * The last tap that opens the sheet is an adb tap on our own button (so the Maestro focus guard
 * never sees the sheet mid-run). The sheet is only ever closed with Back: nothing in it is tapped.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const focused = (adb) => {
  const out = adb.shell("dumpsys window | grep -E 'mCurrentFocus'");
  return out.match(/mCurrentFocus=Window\{\S+ \S+ ([^}]*)\}/)?.[1]?.trim() ?? out.trim();
};

async function openAndCancelShareSheet(ctx, buttonId, shotName) {
  const node = await ctx.waitFor(ctx.byId(buttonId), 15000);
  if (!node) throw new Error(`${buttonId} not on screen`);
  const { x, y } = ctx.center(node);
  ctx.adb.shell('input', 'tap', String(x), String(y));
  let win = '';
  for (let i = 0; i < 15; i++) {
    await ctx.sleep(1000);
    win = focused(ctx.adb);
    if (win && !/com\.karyavali\.app/.test(win)) break;
  }
  const shot = join(ctx.dir, '..', '..', 'artifacts', 'm2a-share-sheets');
  ctx.log(`share sheet window: ${win}`);
  try {
    mkdirSync(shot, { recursive: true });
    writeFileSync(
      join(shot, `${shotName}-${ctx.isEmulator ? 'emu' : 'phone'}.png`),
      ctx.adb.screencap(),
    );
  } catch {
    /* evidence only */
  }
  if (!/Chooser|intentresolver|ResolverActivity|sharesheet/i.test(win)) {
    throw new Error(`expected the system share sheet, focused window is "${win}"`);
  }
  // Cancel: Back only (never a tap in another app's window).
  ctx.adb.shell('input', 'keyevent', 'KEYCODE_BACK');
  for (let i = 0; i < 10; i++) {
    await ctx.sleep(1000);
    if (/com\.karyavali\.app/.test(focused(ctx.adb))) return;
  }
  throw new Error(`app not back in front after Back (focused: ${focused(ctx.adb)})`);
}

export default {
  name: 'M2a - Invite banner and Send invite open the share sheet',
  tags: ['m2a', 'members', 'invite'],
  emulatorOnly: false,
  async run(ctx) {
    // Each part is reported; the cleanup always runs.
    const failures = [];
    const part = async (fn) => {
      try {
        await fn();
      } catch (e) {
        failures.push(e.message);
      }
    };
    await part(async () => {
      await ctx.maestro('01-pending-member.yaml');
      await openAndCancelShareSheet(ctx, 'members\.menu-send-invite', 'member-invite');
    });
    await part(async () => {
      await ctx.maestro('02-banner.yaml');
      await openAndCancelShareSheet(ctx, 'task\.invite-send', 'task-invite');
    });
    await part(() => ctx.maestro('03-cleanup.yaml'));
    if (failures.length) throw new Error(failures.join(' || '));
  },
};
