import {
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  Circle,
  CircleCheck,
  Contrast,
  Equal,
  type LucideIcon,
} from 'lucide-react-native';

import type { Priority, StatusCategory } from '@karyavali/shared';

import { TAG_NAMES, type TagName } from '@/theme/tokens';

import { taskStrings } from '../strings';

/** Status type visuals (design-tokens §2.3): shape carries the meaning, colour is second. */
export const STATUS_META: Record<
  StatusCategory,
  { icon: LucideIcon; label: string; fg: string; bg: string }
> = {
  open: {
    icon: Circle,
    get label() {
      return taskStrings.status.categories.open;
    },
    fg: 'text-status-not-started',
    bg: 'bg-status-not-started-tint',
  },
  in_progress: {
    icon: Contrast,
    get label() {
      return taskStrings.status.categories.in_progress;
    },
    fg: 'text-status-in-progress',
    bg: 'bg-status-in-progress-tint',
  },
  done: {
    icon: CircleCheck,
    get label() {
      return taskStrings.status.categories.done;
    },
    fg: 'text-status-done',
    bg: 'bg-status-done-tint',
  },
};

/** Priority visuals (design-tokens §2.4): four distinct shapes. None has no icon. */
export const PRIORITY_META: Record<Priority, { icon: LucideIcon; label: string; fg: string }> = {
  urgent: {
    icon: ChevronsUp,
    get label() {
      return taskStrings.priority.levels.urgent;
    },
    fg: 'text-priority-urgent',
  },
  high: {
    icon: ChevronUp,
    get label() {
      return taskStrings.priority.levels.high;
    },
    fg: 'text-priority-high',
  },
  medium: {
    icon: Equal,
    get label() {
      return taskStrings.priority.levels.medium;
    },
    fg: 'text-priority-medium',
  },
  low: {
    icon: ChevronDown,
    get label() {
      return taskStrings.priority.levels.low;
    },
    fg: 'text-priority-low',
  },
};

export function priorityLabel(p: Priority | null): string {
  return p ? PRIORITY_META[p].label : taskStrings.priority.none;
}

export const TAG_COLORS = TAG_NAMES;
export type TagColor = TagName;

/** Static class names (NativeWind cannot see dynamically built ones). */
export const TAG_CLASSES: Record<TagColor, { fg: string; bg: string }> = {
  gray: { fg: 'text-tag-gray-fg', bg: 'bg-tag-gray-bg' },
  red: { fg: 'text-tag-red-fg', bg: 'bg-tag-red-bg' },
  orange: { fg: 'text-tag-orange-fg', bg: 'bg-tag-orange-bg' },
  amber: { fg: 'text-tag-amber-fg', bg: 'bg-tag-amber-bg' },
  green: { fg: 'text-tag-green-fg', bg: 'bg-tag-green-bg' },
  teal: { fg: 'text-tag-teal-fg', bg: 'bg-tag-teal-bg' },
  blue: { fg: 'text-tag-blue-fg', bg: 'bg-tag-blue-bg' },
  purple: { fg: 'text-tag-purple-fg', bg: 'bg-tag-purple-bg' },
  pink: { fg: 'text-tag-pink-fg', bg: 'bg-tag-pink-bg' },
};

export function tagClasses(color: string | null | undefined) {
  return TAG_CLASSES[
    (TAG_COLORS as readonly string[]).includes(color ?? '') ? (color as TagColor) : 'gray'
  ];
}

/** Default colour for a new tag: the first palette colour no tag uses yet (ux-spec T7). */
export function nextTagColor(used: readonly string[]): TagColor {
  return TAG_COLORS.find((c) => !used.includes(c)) ?? TAG_COLORS[used.length % TAG_COLORS.length]!;
}
