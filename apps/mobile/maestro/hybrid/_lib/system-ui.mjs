/**
 * Helpers for hybrids that open a window outside the app (share sheet, WhatsApp, photo picker,
 * document picker). Not a hybrid itself (no hybrid.mjs here), so loadHybrids() skips this folder.
 *
 * Safety rules (CLAUDE.md, README "Focus guard"): the opening tap is an adb tap on our own button;
 * share sheets and WhatsApp are only ever closed with Back (nothing in them is tapped). Pickers
 * (photo picker, document picker) are only driven on the emulator, by tapping the test file we
 * pushed and the picker's own "Add"/"Select" button; never an OK/Allow in a dialog.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const APP_RE = /com\.karyavali\.app/;
export const SHARE_RE = /Chooser|intentresolver|ResolverActivity|sharesheet/i;

export function focused(adb) {
  const out = adb.shell("dumpsys window | grep -E 'mCurrentFocus'");
  return out.match(/mCurrentFocus=Window\{\S+ \S+ ([^}]*)\}/)?.[1]?.trim() ?? out.trim();
}

export function evidence(ctx, folder, name) {
  const dir = join(ctx.dir, '..', '..', 'artifacts', folder);
  try {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${name}-${ctx.isEmulator ? 'emu' : 'phone'}.png`);
    writeFileSync(file, ctx.adb.screencap());
    return file;
  } catch {
    return null;
  }
}

export async function tapId(ctx, idRe, ms = 15000) {
  const node = await ctx.waitFor(ctx.byId(idRe), ms);
  if (!node) throw new Error(`${idRe} not on screen`);
  const { x, y } = ctx.center(node);
  ctx.adb.shell('input', 'tap', String(x), String(y));
  return node;
}

/** Waits until a window other than the app has focus; returns its name. */
export async function waitForeign(ctx, ms = 15000) {
  let win = '';
  for (let t = 0; t < ms; t += 1000) {
    await ctx.sleep(1000);
    win = focused(ctx.adb);
    if (win && !APP_RE.test(win) && !/StatusBar|NotificationShade|=null/.test(win)) return win;
  }
  return win;
}

export async function waitApp(ctx, ms = 15000) {
  for (let t = 0; t < ms; t += 1000) {
    await ctx.sleep(1000);
    if (APP_RE.test(focused(ctx.adb))) return true;
  }
  return false;
}

/** Back only, up to `times` presses, until the app is in front again. */
export async function backToApp(ctx, times = 3) {
  for (let i = 0; i < times; i++) {
    if (APP_RE.test(focused(ctx.adb))) return;
    ctx.adb.shell('input', 'keyevent', 'KEYCODE_BACK');
    if (await waitApp(ctx, 4000)) return;
  }
  throw new Error(`app not back in front after Back (focused: ${focused(ctx.adb)})`);
}

/**
 * Taps our button, checks the foreign window matches `expect`, saves a screenshot and closes it
 * with Back. Returns the window name.
 */
export async function openAndBackOut(ctx, buttonId, expect, folder, shot) {
  await tapId(ctx, buttonId);
  const win = await waitForeign(ctx);
  ctx.log(`${shot}: focused window ${win}`);
  evidence(ctx, folder, shot);
  const ok = expect.test(win);
  await backToApp(ctx);
  if (!ok) throw new Error(`${shot}: expected ${expect}, focused window was "${win}"`);
  return win;
}

/** Pushes a fixture to the device and asks the media scanner to index it. */
export function pushMedia(ctx, local, remote) {
  ctx.adb.run(['push', local, remote]);
  ctx.adb.shell(
    'am',
    'broadcast',
    '-a',
    'android.intent.action.MEDIA_SCANNER_SCAN_FILE',
    '-d',
    `file://${remote}`,
  );
}

const attr = (n, k) => n.attrs?.[k] ?? '';
export const textOrDesc = (re) => (n) =>
  re.test(attr(n, 'text')) || re.test(attr(n, 'content-desc'));

/** Taps the first node (any package) matching pred; returns false when none is on screen. */
export async function tapWhere(ctx, pred, ms = 10000) {
  const node = await ctx.waitFor(pred, ms);
  if (!node?.bounds) return false;
  const target = ctx.ancestor(node, (p) => attr(p, 'clickable') === 'true') ?? node;
  const { x, y } = ctx.center(target.bounds ? target : node);
  ctx.adb.shell('input', 'tap', String(x), String(y));
  return true;
}
