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

const t = (fg: ColorToken, bg: ColorToken): ContrastPair => ({ fg, bg, min: AA.text });
const ui = (fg: ColorToken, bg: ColorToken): ContrastPair => ({ fg, bg, min: AA.nonText });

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
  ui('input', 'card'),
  ui('input', 'background'),
  ui('ring', 'card'),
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
  ui('input', 'card'),
  ui('input', 'background'),
  ui('input', 'popover'),
  ui('ring', 'background'),
  ...tagPairs(),
];

export const CONTRAST_PAIRS: Record<ColorScheme, ContrastPair[]> = { light: LIGHT, dark: DARK };
