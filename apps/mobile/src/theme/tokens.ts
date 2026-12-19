/**
 * Design tokens: the single source of truth for colours, from .ai/design/design-tokens.md v1.0.
 *
 * - global.css holds the same colours as CSS variables (HSL triplets, shadcn style) for
 *   NativeWind classes. It is generated from this file: `npm run theme:css`. A unit test fails
 *   when the two drift apart.
 * - JS code that cannot use classes (navigation theme, icon `color` props, status bar) reads
 *   `colors` from here via `useThemeColors()`.
 *
 * Keys are camelCase; the CSS variable is the kebab-case form (`mutedForeground` →
 * `--muted-foreground`, `tagRedFg` → `--tag-red-fg`).
 *
 * This file must stay erasable TypeScript with no imports: scripts/generate-theme-css.mts runs
 * it directly with Node's type stripping.
 */

export const TAG_NAMES = [
  'gray',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
] as const;
export type TagName = (typeof TAG_NAMES)[number];

const light = {
  // Core (shadcn names)
  background: '#F2F4F7',
  foreground: '#0B1220',
  card: '#FFFFFF',
  cardForeground: '#0B1220',
  popover: '#FFFFFF',
  popoverForeground: '#0B1220',
  primary: '#0062C4',
  primaryForeground: '#FFFFFF',
  secondary: '#EEF0F3',
  secondaryForeground: '#0B1220',
  muted: '#EEF0F3',
  mutedForeground: '#5B6472',
  accent: '#E8EBF0',
  accentForeground: '#0B1220',
  destructive: '#C4281C',
  destructiveForeground: '#FFFFFF',
  border: '#DCE1E8',
  input: '#7A8494',
  ring: '#0062C4',
  // App-specific
  primaryTint: '#E6F0FB',
  success: '#1F7A3A',
  successTint: '#E7F4EC',
  warning: '#8A5A00',
  warningTint: '#FBF3E0',
  destructiveTint: '#FCEBEA',
  skeleton: '#EEF0F3',
  /** Selected segment of a segmented control, one step above its `--muted` track (audit P5). */
  segmentSelected: '#FFFFFF',
  // Status types
  statusNotStarted: '#5B6472',
  statusNotStartedTint: '#EEF0F3',
  statusInProgress: '#0062C4',
  statusInProgressTint: '#E6F0FB',
  statusDone: '#1F7A3A',
  statusDoneTint: '#E7F4EC',
  // Priority
  priorityUrgent: '#C4281C',
  priorityHigh: '#B34700',
  priorityHighTint: '#FCEFE3',
  priorityMedium: '#8A5A00',
  priorityLow: '#5B6472',
  // States
  blocked: '#C4281C',
  blockedTint: '#FCEBEA',
  dormant: '#5B6472',
  // Tags
  tagGrayFg: '#4B5563',
  tagGrayBg: '#EEF0F3',
  tagRedFg: '#B42318',
  tagRedBg: '#FDECEA',
  tagOrangeFg: '#A63F00',
  tagOrangeBg: '#FDEEE2',
  tagAmberFg: '#7A5200',
  tagAmberBg: '#FBF2DC',
  tagGreenFg: '#1D6B35',
  tagGreenBg: '#E5F3EA',
  tagTealFg: '#0B6B6B',
  tagTealBg: '#E0F3F2',
  tagBlueFg: '#0057B0',
  tagBlueBg: '#E5EFFA',
  tagPurpleFg: '#6B3FB8',
  tagPurpleBg: '#F0EAFB',
  tagPinkFg: '#A3245F',
  tagPinkBg: '#FBE8F1',
};

export type ColorToken = keyof typeof light;
export type Palette = Record<ColorToken, string>;

const dark: Palette = {
  background: '#0A0A0C',
  foreground: '#F2F4F7',
  card: '#1A1A1D',
  cardForeground: '#F2F4F7',
  popover: '#242428',
  popoverForeground: '#F2F4F7',
  primary: '#4DA3FF',
  primaryForeground: '#04121F',
  secondary: '#242428',
  secondaryForeground: '#F2F4F7',
  muted: '#2A2B30',
  mutedForeground: '#A0A7B4',
  accent: '#2E2F35',
  accentForeground: '#F2F4F7',
  destructive: '#FF6B5E',
  destructiveForeground: '#1A0503',
  border: '#2E2F35',
  input: '#6B7280',
  ring: '#4DA3FF',
  primaryTint: '#0F2740',
  success: '#4CC774',
  successTint: '#10291A',
  warning: '#F5C451',
  warningTint: '#2E2610',
  destructiveTint: '#3A1512',
  skeleton: '#2A2B30',
  segmentSelected: '#45464E',
  statusNotStarted: '#A0A7B4',
  statusNotStartedTint: '#2A2B30',
  statusInProgress: '#4DA3FF',
  statusInProgressTint: '#0F2740',
  statusDone: '#4CC774',
  statusDoneTint: '#10291A',
  priorityUrgent: '#FF6B5E',
  priorityHigh: '#FF9F45',
  priorityHighTint: '#33210F',
  priorityMedium: '#F5C451',
  priorityLow: '#A0A7B4',
  blocked: '#FF6B5E',
  blockedTint: '#3A1512',
  dormant: '#A0A7B4',
  tagGrayFg: '#C9CED6',
  tagGrayBg: '#2A2B30',
  tagRedFg: '#FF8A80',
  tagRedBg: '#3A1714',
  tagOrangeFg: '#FFAE6B',
  tagOrangeBg: '#38220F',
  tagAmberFg: '#F2C66D',
  tagAmberBg: '#2F2711',
  tagGreenFg: '#6FD68F',
  tagGreenBg: '#12291A',
  tagTealFg: '#5FD1CC',
  tagTealBg: '#0F2A2A',
  tagBlueFg: '#7DB8FF',
  tagBlueBg: '#10233B',
  tagPurpleFg: '#C2A3FF',
  tagPurpleBg: '#251B3B',
  tagPinkFg: '#FF8FC0',
  tagPinkBg: '#3A1426',
};

export type ColorScheme = 'light' | 'dark';

export const colors: Record<ColorScheme, Palette> = { light, dark };

/**
 * High-contrast overrides (iOS Increase Contrast, Android high-contrast text). Not wired yet:
 * applied in a later wave via an accessibility hook.
 */
export const highContrast: Record<ColorScheme, Partial<Palette>> = {
  light: { mutedForeground: '#3F4754', primary: '#004E9E', ring: '#004E9E', border: '#7A8494' },
  dark: { mutedForeground: '#C3C8D1', primary: '#7DB8FF', ring: '#7DB8FF', border: '#6B7280' },
};

/** Scrim behind sheets and dialogs (rgba, so not part of the HSL palette). */
export const overlay: Record<ColorScheme, string> = {
  light: 'rgba(11, 18, 32, 0.4)',
  dark: 'rgba(0, 0, 0, 0.6)',
};

/** 4 pt grid (design-tokens.md §5). Tailwind's default spacing scale already matches. */
export const space = {
  0.5: 2,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

/**
 * Named layout spacing (design-tokens.md §5, audit P1). Tailwind: `px-gutter`, `gap-groups`,
 * `mt-stack` (tailwind.config.js `spacing`; the sync test keeps the two in step).
 * - `gutter`: screen edge to every block (toolbar, group, banner, group-header row), and the
 *   horizontal padding of rows inside a group.
 * - `groups`: between two groups (or sections) on a screen.
 * - `stack`: between a group header and its group, and between the toolbar and the first block.
 */
export const layout = {
  gutter: 16,
  groups: 24,
  stack: 8,
} as const;

export const size = {
  targetMinIos: 44,
  targetMinAndroid: 48,
  iconSm: 16,
  iconMd: 20,
  iconLg: 24,
  avatarXs: 20,
  avatarSm: 24,
  avatarMd: 32,
  avatarLg: 40,
  avatarXl: 96,
  fab: 56,
  completionCircle: 24,
} as const;

/**
 * Corner radii (design-tokens.md §6, decision O3): four values only, named by what they shape.
 * Tailwind: `rounded-badge`, `rounded-control`, `rounded-group`, `rounded-pill`. 10 is retired.
 * Project icons are not on the scale: their radius is a quarter of their size (a shape, like a
 * circle for people).
 */
export const radius = {
  /** Badges, checklist squares, the Blocked pill's corners. */
  badge: 6,
  /** Text fields, search, buttons, segmented control, toolbar icon buttons, board cards, tiles. */
  control: 12,
  /** Grouped lists, banners, board columns, sheet top corners, wide-window dialogs. */
  group: 16,
  /** Chips, avatars, the FAB, round icon buttons, completion circles. */
  pill: 9999,
} as const;

export const motion = {
  durationFast: 150,
  durationBase: 220,
  durationSlow: 320,
  springMove: { damping: 18, stiffness: 220, mass: 1 },
  delayCompleteCollapse: 1500,
} as const;

/** `camelCase` token key → `kebab-case` CSS variable name (without the leading `--`). */
export function cssVarName(token: string): string {
  return token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}
