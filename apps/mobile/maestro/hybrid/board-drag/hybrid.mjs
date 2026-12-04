/**
 * Long-press drag of a card from To do into the Doing column (F3). Maestro has no
 * press-hold-and-drag, so the drag itself is `adb shell input draganddrop` (down, hold past the
 * long-press timeout, move, up) from the card to the peeking Doing column at the right edge.
 */
import { flowVars } from '../../../scripts/test-tools/maestro.mjs';

export default {
  name: 'M1 - Drag a card between columns',
  tags: ['m1', 'board'],
  emulatorOnly: false,
  async run(ctx) {
    const { RUN } = flowVars();
    await ctx.maestro('01-setup.yaml');
    const title = ctx.find(ctx.byText(`Drag me ${RUN}`));
    if (!title) throw new Error('card not found after setup');
    const card = ctx.ancestor(title, ctx.byId('board\.card-.*')) ?? title;
    const from = ctx.center(card);
    // Target: the visible part of the next column (peek) or, failing that, near the right edge.
    const doing = ctx.find(ctx.byId('board\.column-doing'));
    const { width } = ctx.adb.size();
    const x =
      doing && doing.bounds.x0 < width
        ? Math.round((Math.max(doing.bounds.x0, 0) + width) / 2)
        : width - 20;
    const y = from.y;
    ctx.log(`drag ${from.x},${from.y} → ${x},${y}`);
    ctx.adb.shell(
      'input',
      'draganddrop',
      String(from.x),
      String(from.y),
      String(x),
      String(y),
      '1500',
    );
    await ctx.sleep(2500);
    await ctx.maestro('02-verify.yaml');
  },
};
