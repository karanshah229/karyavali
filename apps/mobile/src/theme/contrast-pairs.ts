/**
 * Foreground/background token pairs that must meet WCAG 2.2 AA, from design-tokens.md §3
 * (and the tag palette in §2.6). The contrast unit test asserts every pair; add a pair here
 * whenever a new foreground is used on a new surface.
 */
import { AA } from './color.ts';
import { TAG_NAMES, type ColorScheme, type ColorToken } from './tokens.ts';

export type ContrastPair = {
  fg: ColorToken;
  bg: ColorToken;
  /** Minimum ratio: AA.text (4.5) for text, AA.nonText (3) for boundaries and icons. */
  min: number;
};

/*
 * Boundaries (design-tokens.md §2.1, decision O5). `--input` is the ≥ 3:1 outline of form text
 * fields and checkboxes: there the outline is what shows a field is a field (WCAG 1.4.11), so
 * `input` is asserted below. `--border` is decorative (1.3:1) and deliberately has no pair. The
 * search field (`SearchField`: the toolbar and every picker that searches, KD-10.3) may use the
 * `--border` hairline instead of `--input` because it is identified without its outline: a search
 * icon (≥ 3:1, `--muted-foreground`), a placeholder that passes 4.5:1, a fill that differs from
 * its surface, and its fixed place above the list it searches. On a screen the fill is `--card`
 * on `--background`; on a sheet (whose surface is `--card`) it flips to `--background`, so
 * `mutedForeground` and `foreground` are asserted on both `card` and `background`. While it has
 * focus its edge turns `--ring` (asserted below; web.css, KD-34) and the caret shows. The toolbar's filter
 * and sort buttons, when on, show a `--primary` icon on `--primary-tint` (asserted in both themes).
 */
const t = (fg: ColorToken, bg: ColorToken): ContrastPair => ({ fg, bg, min: AA.text });
const ui = (fg: ColorToken, bg: ColorToken): ContrastPair => ({ fg, bg, min: AA.nonText });

/** What a task row, card or Table row shows, on the tint it has while ticked (KD-57). */
const TICKED: ContrastPair[] = [
  t('destructive', 'primaryTint'),
  t('statusNotStarted', 'primaryTint'),
  t('statusInProgress', 'primaryTint'),
  t('statusDone', 'primaryTint'),
  t('priorityUrgent', 'primaryTint'),
  t('priorityHigh', 'primaryTint'),
  t('priorityMedium', 'primaryTint'),
  t('priorityLow', 'primaryTint'),
];

function tagPairs(): ContrastPair[] {
  return TAG_NAMES.map((name) => {
    const cap = `${name[0]?.toUpperCase()}${name.slice(1)}`;
    return t(`tag${cap}Fg` as ColorToken, `tag${cap}Bg` as ColorToken);
  });
}

const LIGHT: ContrastPair[] = [
  t('foreground', 'card'),
  t('foreground', 'background'),
  t('foreground', 'secondary'),
  t('foreground', 'accent'),
  t('foreground', 'primaryTint'),
  t('cardForeground', 'card'),
  t('popoverForeground', 'popover'),
  t('secondaryForeground', 'secondary'),
  t('accentForeground', 'accent'),
  t('mutedForeground', 'card'),
  t('mutedForeground', 'background'),
  t('mutedForeground', 'muted'),
  t('mutedForeground', 'accent'),
  t('primaryForeground', 'primary'),
  t('primary', 'card'),
  t('primary', 'background'),
  t('primary', 'secondary'),
  t('primary', 'primaryTint'),
  t('destructiveForeground', 'destructive'),
  t('destructive', 'card'),
  t('destructive', 'background'),
  t('destructive', 'destructiveTint'),
  t('blocked', 'blockedTint'),
  t('statusNotStarted', 'statusNotStartedTint'),
  t('statusInProgress', 'statusInProgressTint'),
  t('statusDone', 'statusDoneTint'),
  t('statusDone', 'card'),
  t('success', 'card'),
  t('success', 'successTint'),
  t('statusDone', 'background'),
  t('priorityUrgent', 'card'),
  t('priorityHigh', 'card'),
  t('priorityHigh', 'background'),
  t('priorityHigh', 'priorityHighTint'),
  t('priorityMedium', 'card'),
  t('priorityMedium', 'background'),
  t('priorityLow', 'card'),
  t('warning', 'warningTint'),
  t('dormant', 'muted'),
  t('foreground', 'segmentSelected'),
  // Callout tones (components/callout.tsx, KD-10.10). `neutral` is `--card` (pairs above, and
  // `--popover` on a dark sheet). `primary` and `destructive` tints carry text, muted subtitles,
  // the tone icon and `--primary` text actions.
  t('mutedForeground', 'primaryTint'),
  t('foreground', 'destructiveTint'),
  t('primary', 'destructiveTint'),
  ui('input', 'card'),
  ui('input', 'background'),
  ui('ring', 'card'),
  ...TICKED,
  ...tagPairs(),
];

const DARK: ContrastPair[] = [
  t('foreground', 'background'),
  t('foreground', 'card'),
  t('foreground', 'popover'),
  t('foreground', 'secondary'),
  t('foreground', 'muted'),
  t('foreground', 'accent'),
  t('foreground', 'primaryTint'),
  t('cardForeground', 'card'),
  t('popoverForeground', 'popover'),
  t('secondaryForeground', 'secondary'),
  t('accentForeground', 'accent'),
  t('mutedForeground', 'background'),
  t('mutedForeground', 'card'),
  t('mutedForeground', 'popover'),
  t('mutedForeground', 'muted'),
  t('mutedForeground', 'accent'),
  t('primaryForeground', 'primary'),
  t('primary', 'background'),
  t('primary', 'card'),
  t('primary', 'popover'),
  t('primary', 'primaryTint'),
  t('statusInProgress', 'statusInProgressTint'),
  t('destructiveForeground', 'destructive'),
  t('destructive', 'background'),
  t('destructive', 'card'),
  t('destructive', 'popover'),
  t('blocked', 'blockedTint'),
  t('statusNotStarted', 'statusNotStartedTint'),
  t('statusDone', 'card'),
  t('statusDone', 'background'),
  t('statusDone', 'statusDoneTint'),
  t('success', 'successTint'),
  t('priorityUrgent', 'card'),
  t('priorityHigh', 'card'),
  t('priorityHigh', 'priorityHighTint'),
  t('priorityMedium', 'card'),
  t('priorityLow', 'card'),
  t('warning', 'warningTint'),
  t('dormant', 'muted'),
  // Selected segment label (KD-10.9). Only `--foreground` goes on `--segment-selected`:
  // `--muted-foreground` on it is 3.88 and fails.
  t('foreground', 'segmentSelected'),
  // Callout tones (components/callout.tsx, KD-10.10). `neutral` is `--card` (pairs above, and
  // `--popover` on a dark sheet). `primary` and `destructive` tints carry text, muted subtitles,
  // the tone icon and `--primary` text actions.
  t('mutedForeground', 'primaryTint'),
  t('foreground', 'destructiveTint'),
  t('destructive', 'destructiveTint'),
  t('primary', 'destructiveTint'),
  ui('input', 'card'),
  ui('input', 'background'),
  ui('input', 'popover'),
  ui('ring', 'background'),
  // Inside a sheet (sheet.tsx SHEET_SURFACE, KD-10.6) the surface is `--card` and groups, fields
  // and chips are `--popover`: the text pairs on both are above; these are the rest used there.
  ui('ring', 'card'),
  ui('ring', 'popover'),
  t('statusDone', 'popover'),
  t('priorityHigh', 'popover'),
  t('warning', 'popover'),
  ...TICKED,
  ...tagPairs(),
];

export const CONTRAST_PAIRS: Record<ColorScheme, ContrastPair[]> = { light: LIGHT, dark: DARK };
