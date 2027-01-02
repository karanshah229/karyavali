import { TestIds } from '@/constants/test-ids';

const EVERY_MS = 50;
/** The row leaves and the sheet closes within this time. */
const GIVE_UP_MS = 3000;
/** A closing sheet can take the focus with it after it was set: it has to stay for this long. */
const STAYS_MS = 400;

/** Where the focus goes when no row is left: "For you" or the first day, an empty list, the page. */
const HEADINGS = ['[data-testid^="inbox.section-"]', '[data-testid="inbox.empty-title"]', 'h1'];

const shown = (selector: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(
    (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden',
  );
const byId = (testId: string) => shown(`[data-testid="${CSS.escape(testId)}"]`);

/** A key that is still held must not press the button that gets the focus: it would decide the next task. */
function ignoreHeldKey() {
  const onKey = (e: KeyboardEvent) => {
    if (e.type === 'keydown' && e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKey, true);
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKey, true);
}

let running: ReturnType<typeof setInterval> | undefined;

/**
 * KD-104: the button that was pressed goes with its row, and the browser would start again at the top
 * of the page. Moves the focus to the first of `next` (group keys) that is there: to "Approve", or to
 * the row when it has no buttons; without one, to a heading. Not when the person has gone elsewhere.
 */
export function focusRow(left: string, next: readonly string[]): void {
  clearInterval(running);
  ignoreHeldKey();
  const started = Date.now();
  let since = 0;
  let target: HTMLElement | undefined;
  running = setInterval(() => {
    const now = Date.now();
    if (now - started > GIVE_UP_MS) return clearInterval(running);
    if (byId(TestIds.inbox.approve(left)) || shown('[role="dialog"], [role="alertdialog"]')) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) {
      if (active !== target || now - since > STAYS_MS) clearInterval(running);
      return;
    }
    target = undefined;
    for (const key of next) {
      target = byId(TestIds.inbox.approve(key)) ?? byId(TestIds.inbox.row(key));
      if (target) break;
    }
    // One by one: the page's own heading is first in the document.
    for (const heading of HEADINGS) target ??= shown(heading);
    if (!target) return;
    if (target.tabIndex < 0) target.tabIndex = -1;
    target.focus();
    since = now;
  }, EVERY_MS);
}
