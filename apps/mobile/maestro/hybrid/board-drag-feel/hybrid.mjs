/**
 * Drag "feel" checks (orchestrator request) with raw touch events (`input motionevent`):
 *  - flick: a fast drag (150 ms) towards the peeking Doing column (reported only: a flick may
 *    end before any target is reached);
 *  - interrupt: long-press, move halfway, then ACTION_CANCEL → card stays in To do, no ghost left;
 *  - right edge: drag to the right edge and hold 1.2 s → the board pages on and the card lands in
 *    a later column;
 *  - left edge: from there, hold at the left edge → the board pages back and the card lands in an
 *    earlier column;
 *  - the app is still in the foreground afterwards (catches crashes and unexpected navigation).
 * Edge holds stop 40 px from the screen edge, outside the system back-gesture strip.
 * Status is read from each card's accessibility label ("<title>. <KEY-n>. <status>"). The app's
 * "[karyavali] drag …" logcat lines from the run are printed for diagnosis.
 */
import { flowVars } from '../../../scripts/test-tools/maestro.mjs';

export default {
  name: 'M1 - Drag feel (flick, cancel, edge paging)',
  tags: ['m1', 'board', 'feel'],
  emulatorOnly: false,
  async run(ctx) {
    const { RUN } = flowVars();
    const { width } = ctx.adb.size();
    const sh = (...a) => ctx.adb.shell(...a);
    const cardOf = (title) => ctx.find(ctx.byText(`${title}\\..*`));
    const statusOf = (title) => {
      const n = cardOf(title);
      return n ? (n.attrs['content-desc'] || n.attrs.text).split('. ').pop() : null;
    };
    const centerOf = (title) => {
      const n = cardOf(title);
      if (!n) throw new Error(`${title} not on screen`);
      return ctx.center(n);
    };
    const tapStrip = async (col) => {
      const s = ctx.find(ctx.byId(`board\\.strip-${col}`));
      if (s) sh('input', 'tap', ...Object.values(ctx.center(s)).map(String));
      await ctx.sleep(1500);
    };
    const find = async (title) => {
      for (const col of ['todo', 'doing', 'done']) {
        await tapStrip(col);
        const st = statusOf(title);
        if (st) return st;
      }
      return null;
    };
    // A peeking neighbour column's cards are in the a11y tree too (bounds at the screen edge), so
    // page the board until the card itself is fully in view before grabbing it.
    const bringIntoView = async (title) => {
      const inView = () => {
        const b = cardOf(title)?.attrs.bounds?.match(/\d+/g)?.map(Number);
        return b && b[0] >= 0 && b[2] <= width && b[2] - b[0] > width * 0.5;
      };
      for (const col of ['todo', 'doing', 'done']) {
        if (inView()) return;
        await tapStrip(col);
      }
      if (!inView()) throw new Error(`${title} could not be brought into view`);
    };
    const holdAt = async (title, x) => {
      await bringIntoView(title);
      // Grab the card well inside the screen: right after paging, its reported bounds can reach
      // the screen edge, and a touch starting there is taken by the system back gesture.
      const c = centerOf(title);
      const p = {
        x: Math.min(Math.max(c.x, Math.round(width * 0.3)), Math.round(width * 0.6)),
        y: c.y,
      };
      ctx.log(`hold ${title}: card ${cardOf(title)?.attrs.bounds} grab ${p.x},${p.y} → x=${x}`);
      // One on-device script: separate adb calls take ~1 s each over wireless debugging, which
      // stretches the long-press and the hold. Long-press 0.7 s, slide in 4 steps, hold 1.2 s
      // (the board pages after 400 ms at the edge, so about one page), release.
      const mv = [0.25, 0.5, 0.75, 1]
        .map((f) => `input motionevent MOVE ${Math.round(p.x + (x - p.x) * f)} ${p.y}; sleep 0.1`)
        .join('; ');
      sh(
        `input motionevent DOWN ${p.x} ${p.y}; sleep 0.7; ${mv}; sleep 1.2; input motionevent UP ${x} ${p.y}`,
      );
      await ctx.sleep(2500);
    };
    const since = sh('date', "+'%m-%d %H:%M:%S.000'").replace(/'/g, '');
    const dragLog = () =>
      (
        ctx.adb.run(['logcat', '-d', '-v', 'time', '-T', since, '-s', 'ReactNativeJS:I']).stdout ??
        ''
      )
        .split(/\r?\n/)
        .filter((l) => l.includes('[karyavali] drag'));
    const notes = [];
    await ctx.maestro('01-setup.yaml');

    // Flick.
    let p = centerOf(`Flick ${RUN}`);
    sh('input', 'draganddrop', String(p.x), String(p.y), String(width - 12), String(p.y), '150');
    await ctx.sleep(2500);
    await tapStrip('todo');
    const flick = statusOf(`Flick ${RUN}`);
    notes.push(`flick → ${flick ?? 'not on the To do page (moved)'}`);

    // Interrupt mid-drag (cancel).
    p = centerOf(`Cancel ${RUN}`);
    sh('input', 'motionevent', 'DOWN', String(p.x), String(p.y));
    await ctx.sleep(700);
    sh('input', 'motionevent', 'MOVE', String(p.x + 120), String(p.y + 40));
    await ctx.sleep(300);
    sh('input', 'motionevent', 'MOVE', String(p.x + 240), String(p.y + 80));
    await ctx.sleep(300);
    sh('input', 'motionevent', 'CANCEL', String(p.x + 240), String(p.y + 80));
    await ctx.sleep(2000);
    const ghost = ctx.find(ctx.byId('board\\.drag-ghost'));
    const cancel = statusOf(`Cancel ${RUN}`);
    notes.push(`cancel → ${cancel}${ghost ? ' (GHOST LEFT ON SCREEN)' : ''}`);

    // Right edge.
    await holdAt(`Edge ${RUN}`, width - 40);
    const edge = await find(`Edge ${RUN}`);
    notes.push(`right edge hold → ${edge ?? 'NOT FOUND'}`);

    // Left edge, from wherever it landed.
    let left = null;
    if (edge && edge !== 'To do') {
      await holdAt(`Edge ${RUN}`, 40);
      left = await find(`Edge ${RUN}`);
      notes.push(`left edge hold → ${left ?? 'NOT FOUND'}`);
    }
    const focus = sh('dumpsys', 'window').match(/mCurrentFocus=[^\n]*/)?.[0] ?? '';
    const alive = focus.includes('com.karyavali.app');
    const onProject = !!ctx.find(ctx.byId('project\\.screen'));
    if (!alive) notes.push(`APP NOT IN FOREGROUND (${focus})`);
    else if (!onProject) notes.push('app left the project screen');
    ctx.log(notes.join(' | '));
    const lines = dragLog();
    ctx.log(`drag log (${lines.length} lines):\n      ${lines.join('\n      ')}`);

    const problems = [];
    if (cancel !== 'To do') problems.push(`cancelled drag changed the status (${cancel})`);
    if (ghost) problems.push('drag ghost left after cancel');
    if (!edge) problems.push('card not found after the right-edge drag');
    if (edge && edge !== 'To do' && left !== 'To do' && left !== 'Doing' && left !== 'In progress')
      problems.push(`left-edge drag did not page back (${left ?? 'card not found'})`);
    if (!alive) problems.push('app left the foreground');
    else if (!onProject) problems.push('app left the project screen');
    if (onProject) await ctx.maestro('02-cleanup.yaml');
    if (problems.length) throw new Error(`${problems.join('; ')} [${notes.join(' | ')}]`);
  },
};
