/**
 * Accessibility checks over a uiautomator hierarchy dump (pure functions, no device access).
 *
 * Checks (ids are used in reports and in maestro/a11y-allowlist.json):
 *   missing-label     clickable/focusable/editable node with no text, content-desc or hint, and
 *                     (for containers) no labelled descendant TalkBack could read
 *   touch-target      clickable node smaller than 48 x 48 dp (finding carries `size: { w, h }`
 *                     in dp; dumps cannot see hitSlop, see isAllowed)
 *   duplicate-label   two or more clickable nodes on one screen with the same label but
 *                     different ids (ambiguous for screen-reader users)
 *   text-clipped      text node partly outside its clipping ancestor or the screen (any scale)
 *   text-not-scaled   (font scale 2.0 run) text whose height did not grow vs the 1.0 run:
 *                     fixed height or allowFontScaling={false}
 *   text-ellipsized   text that ends in "…" (manual or reported truncation)
 *   low-contrast      (warning only) estimated text contrast from the screenshot below 4.5:1
 */

const ATTR = /([\w-]+)="([^"]*)"/g;
const unescape = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#10;/g, '\n')
    .replace(/&amp;/g, '&');

export function parseHierarchy(xml) {
  const root = { attrs: {}, children: [], parent: null, depth: -1 };
  let cur = root;
  const re = /<(\/?)node\b([^>]*?)(\/?)>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[1]) {
      cur = cur.parent ?? root;
      continue;
    }
    const attrs = {};
    for (const a of m[2].matchAll(ATTR)) attrs[a[1]] = unescape(a[2]);
    const b = (attrs.bounds ?? '').match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
    const node = {
      attrs,
      children: [],
      parent: cur,
      depth: cur.depth + 1,
      bounds: b ? { x0: +b[1], y0: +b[2], x1: +b[3], y1: +b[4] } : null,
    };
    cur.children.push(node);
    if (!m[3]) cur = node;
  }
  return root;
}

export function* walk(node) {
  for (const c of node.children) {
    yield c;
    yield* walk(c);
  }
}

const t = (n) => (n.attrs.text ?? '').trim();
const desc = (n) => (n.attrs['content-desc'] ?? '').trim();
const hint = (n) => (n.attrs.hint ?? '').trim();
const yes = (v) => v === 'true';
export const nodeId = (n) => n.attrs['resource-id'] ?? '';
const isEditable = (n) => /EditText/.test(n.attrs.class ?? '');
const actionable = (n) =>
  yes(n.attrs.clickable) ||
  yes(n.attrs['long-clickable']) ||
  isEditable(n) ||
  yes(n.attrs.checkable);
const ownLabel = (n) => desc(n) || t(n) || (isEditable(n) ? hint(n) : '');

/** Label TalkBack would read for an actionable node: own label, else non-actionable descendants. */
export function readableLabel(n) {
  const own = ownLabel(n);
  if (own) return own;
  const parts = [];
  const visit = (x) => {
    for (const c of x.children) {
      if (actionable(c) && c !== n) continue;
      const l = desc(c) || t(c);
      if (l) parts.push(l);
      else visit(c);
    }
  };
  visit(n);
  return parts.join(' ').trim();
}

const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const visible = (n) => n.bounds && area(n.bounds) > 0;

export function describe(n) {
  return [
    nodeId(n) && `id ${nodeId(n)}`,
    desc(n) && `label "${desc(n)}"`,
    t(n) && `text "${t(n).slice(0, 60)}"`,
    (n.attrs.class ?? '').split('.').pop(),
    n.bounds && `[${n.bounds.x0},${n.bounds.y0}][${n.bounds.x1},${n.bounds.y1}]`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Only our app's nodes (skip system UI, permission dialogs, IME). */
const ours = (n, appId) => !n.attrs.package || n.attrs.package === appId;

export function checkScreen({
  xml,
  density,
  screen,
  appId,
  screenSize,
  fontScale = 1,
  baseline = null,
}) {
  const root = parseHierarchy(xml);
  const dp = (px) => px / (density / 160);
  const findings = [];
  const add = (check, n, message, level = 'error', extra = {}) =>
    findings.push({
      screen,
      check,
      level,
      id: nodeId(n),
      label: readableLabel(n) || t(n),
      element: describe(n),
      message,
      fontScale,
      ...extra,
    });

  const nodes = [...walk(root)].filter((n) => ours(n, appId) && visible(n));
  // Scrolled partly out of a scroll container (its reported bounds are only the visible part).
  const cutByScroll = (n) => {
    for (let p = n.parent; p && p.bounds; p = p.parent) {
      if (!yes(p.attrs.scrollable)) continue;
      const b = n.bounds,
        c = p.bounds;
      return b.y0 <= c.y0 + 1 || b.y1 >= c.y1 - 1 || b.x0 <= c.x0 + 1 || b.x1 >= c.x1 - 1;
    }
    return false;
  };

  for (const n of nodes) {
    if (!actionable(n) && !yes(n.attrs.focusable)) continue;
    if (!actionable(n) && yes(n.attrs.focusable)) {
      // Focusable but not actionable: only needs something to read.
      if (
        !readableLabel(n) &&
        n.children.length === 0 &&
        !/Layout|ViewGroup|View$/.test(n.attrs.class ?? '')
      )
        add('missing-label', n, 'Focusable element has nothing for a screen reader to read.');
      continue;
    }
    const label = readableLabel(n);
    if (!label)
      add(
        'missing-label',
        n,
        'Control has no text or content description (and no readable child text).',
      );
    if (!yes(n.attrs.enabled) && !label) continue;
    const w = dp(n.bounds.x1 - n.bounds.x0);
    const h = dp(n.bounds.y1 - n.bounds.y0);
    // Ignore targets cut by the screen edge (scrolled partly off screen).
    const cut =
      screenSize &&
      (n.bounds.y0 <= 0 ||
        n.bounds.x0 <= 0 ||
        n.bounds.y1 >= screenSize.height ||
        n.bounds.x1 >= screenSize.width);
    if ((w < 47.5 || h < 47.5) && !cut && cutByScroll(n)) continue; // only partly in view
    if ((w < 47.5 || h < 47.5) && !cut)
      add(
        'touch-target',
        n,
        `Touch target ${w.toFixed(0)} x ${h.toFixed(0)} dp (minimum 48 x 48).`,
        'error',
        { size: { w, h } },
      );
  }

  // Duplicate labels among actionable nodes.
  const byLabel = new Map();
  for (const n of nodes.filter(actionable)) {
    const l = readableLabel(n).toLowerCase();
    if (!l) continue;
    if (!byLabel.has(l)) byLabel.set(l, []);
    byLabel.get(l).push(n);
  }
  for (const [, group] of byLabel) {
    const ids = new Set(group.map(nodeId));
    if (group.length > 1 && (ids.size > 1 || ids.has('')))
      add(
        'duplicate-label',
        group[1],
        `${group.length} controls share the label "${readableLabel(group[0])}": ${group.map(describe).join(' | ')}`,
      );
  }

  // Text clipping and truncation.
  for (const n of nodes) {
    if (!t(n)) continue;
    if (/(…|\.\.\.)$/.test(t(n)))
      add('text-ellipsized', n, 'Text ends in an ellipsis (truncated).', 'warning');
    let clip = null;
    for (let p = n.parent; p && p.bounds; p = p.parent) {
      if (yes(p.attrs.scrollable)) break; // scroll containers clip by design
      if (/ViewGroup|Layout|ScrollView|View$/.test(p.attrs.class ?? '')) {
        const b = n.bounds,
          c = p.bounds;
        const inside = b.x0 >= c.x0 - 1 && b.y0 >= c.y0 - 1 && b.x1 <= c.x1 + 1 && b.y1 <= c.y1 + 1;
        const overlaps = b.x0 < c.x1 && b.x1 > c.x0 && b.y0 < c.y1 && b.y1 > c.y0;
        if (!inside && overlaps) {
          clip = p;
          break;
        }
      }
    }
    if (clip) add('text-clipped', n, `Text extends outside its container (${describe(clip)}).`);
  }

  // Font scale 2.0 vs 1.0: text that did not grow.
  if (baseline && fontScale > 1) {
    const base = new Map();
    for (const n of [...walk(parseHierarchy(baseline))].filter(
      (x) => ours(x, appId) && visible(x) && t(x),
    ))
      base.set(`${nodeId(n)}|${t(n)}`, n);
    for (const n of nodes) {
      if (!t(n) || /EditText/.test(n.attrs.class ?? '') || cutByScroll(n)) continue;
      const b = base.get(`${nodeId(n)}|${t(n)}`);
      if (!b) continue;
      const h1 = b.bounds.y1 - b.bounds.y0;
      const h2 = n.bounds.y1 - n.bounds.y0;
      if (h1 > 0 && h2 / h1 < 1.08)
        add(
          'text-not-scaled',
          n,
          `Text height ${dp(h1).toFixed(0)} dp at 1.0 and ${dp(h2).toFixed(0)} dp at ${fontScale}: fixed height or font scaling off.`,
        );
    }
  }

  return { findings, textNodes: nodes.filter((n) => t(n)) };
}

const MIN_TARGET_DP = 48;

/** hitSlop as the app passes it: a number, or { top, bottom, left, right } (missing sides 0). */
function slopSides(slop) {
  if (typeof slop === 'number') return { top: slop, bottom: slop, left: slop, right: slop };
  const n = (v) => (typeof v === 'number' ? v : 0);
  return { top: n(slop?.top), bottom: n(slop?.bottom), left: n(slop?.left), right: n(slop?.right) };
}

/**
 * Effective touch target (dp) of a touch-target finding once the element's hitSlop is added.
 * Null when the finding has no measured size.
 */
export function effectiveTarget(f, hitSlop) {
  if (!f.size) return null;
  const s = slopSides(hitSlop);
  return { w: f.size.w + s.left + s.right, h: f.size.h + s.top + s.bottom };
}

/**
 * Allowlist entries: { screen?, check, id?, label?, hitSlop?, reason } (strings are regexes,
 * full match). Entries without a reason are ignored.
 *
 * `hitSlop` (touch-target only) is for controls whose visual box is under 48 dp but whose
 * Pressable has a hitSlop that makes the real target at least 48 dp. uiautomator dumps only show
 * the visual bounds, so the entry states the hitSlop the code passes (same value or object) and
 * the finding is allowed only if the measured size plus that slop reaches 48 x 48 dp. A control
 * that is still too small with its slop (or grows smaller) stays an error.
 */
export function isAllowed(f, allowlist) {
  const full = (re, s) => re === undefined || new RegExp(`^(?:${re})$`).test(s ?? '');
  return allowlist.some((a) => {
    if (!a.reason) return false;
    if (
      !full(a.check, f.check) ||
      !full(a.screen, f.screen) ||
      !full(a.id, f.id) ||
      !full(a.label, f.label)
    )
      return false;
    if (a.hitSlop === undefined) return true;
    if (f.check !== 'touch-target') return false;
    const eff = effectiveTarget(f, a.hitSlop);
    return !!eff && eff.w >= MIN_TARGET_DP - 0.5 && eff.h >= MIN_TARGET_DP - 0.5;
  });
}
