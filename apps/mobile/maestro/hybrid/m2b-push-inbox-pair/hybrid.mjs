/**
 * M2b push and Inbox + M3 presence on two devices (m2-plan exit test "get notified"), run by
 * `npm run e2e:pair -- --hybrid m2b-push-inbox-pair`. A = user 1 on the emulator, B = user 2 on
 * the phone.
 *  1. B opens the Inbox, then goes to the home screen (Home key).
 *  2. A shares a project with B and assigns "Ping" to B.
 *  3. B receives the push (dumpsys notification, our package only); the hybrid opens the shade and
 *     taps that notification (found by its text, our own notification only); the app opens T3 on
 *     the Inbox tab; back → the row is read.
 *  4. A @mentions B; B (in the app) gets an unread row + "Inbox, n unread"; Mentions filter;
 *     Mark all as read; tapping the row opens T3.
 *  5. Presence: A and B on the same task see "… is here"; B leaves → it goes away on A.
 */
import { evidence, waitApp } from '../_lib/system-ui.mjs';

function ourNotifications(adb) {
  const out = adb.shell('dumpsys', 'notification', '--noredact');
  return out
    .split(/NotificationRecord\(/)
    .filter((blk) => /pkg=com\.karyavali\.app/.test(blk))
    .map((blk) => ({
      title: blk.match(/android\.title=\w+ \((.*)\)/)?.[1] ?? '',
      text: blk.match(/android\.text=\w+ \((.*)\)/)?.[1] ?? '',
      channel: blk.match(/channel=(\S+)/)?.[1] ?? '',
    }));
}

export default {
  name: 'M2b/M3 - Two devices: push, Inbox, mention, presence',
  tags: ['m2b', 'm3', 'two-device'],
  devices: 2,
  async run(ctx) {
    const { a, b } = ctx;
    await b.maestro('01-b-inbox.yaml');
    b.adb.shell('input', 'keyevent', 'KEYCODE_HOME');
    await a.maestro('02-a-assign.yaml');

    const failures = [];
    let hit = null;
    for (let i = 0; i < 60 && !hit; i++) {
      await ctx.sleep(2000);
      hit = ourNotifications(b.adb).find((n) => /Ping /.test(`${n.title} ${n.text}`)) ?? null;
    }
    if (!hit) {
      evidence(b, 'm2b-push', 'no-push');
      failures.push('B got no push for the assignment within 120 s');
      // Keep going without the push: the Inbox records every event anyway.
      await b.maestro('03b-b-inbox-without-push.yaml');
    } else {
      ctx.log(`push on B: [${hit.channel}] ${hit.title} | ${hit.text}`);
      b.adb.shell('cmd', 'statusbar', 'expand-notifications');
      await ctx.sleep(2500);
      evidence(b, 'm2b-push', 'shade');
      const node = await b.waitFor(
        (n) =>
          /com\.android\.systemui/.test(n.attrs.package ?? '') &&
          /Ping /.test(`${n.attrs.text ?? ''} ${n.attrs['content-desc'] ?? ''}`),
        10000,
      );
      if (!node) {
        b.adb.shell('cmd', 'statusbar', 'collapse');
        throw new Error('our notification is not in the shade');
      }
      const { x, y } = b.center(node);
      b.adb.shell('input', 'tap', String(x), String(y));
      if (!(await waitApp(b, 20000))) {
        b.adb.shell('cmd', 'statusbar', 'collapse');
        throw new Error('tapping the push did not open the app');
      }
      await b.maestro('03-b-opened.yaml');
    }
    await a.maestro('04-a-mention.yaml');
    await b.maestro('05-b-mention.yaml');
    await a.maestro('06-a-presence.yaml');
    await b.maestro('07-b-presence.yaml');
    await a.maestro('08-a-cleanup.yaml');
    if (failures.length) throw new Error(failures.join(' || '));
  },
};
