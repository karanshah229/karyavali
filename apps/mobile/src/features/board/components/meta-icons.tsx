import {
  ChevronDown,
  ChevronsUp,
  ChevronUp,
  Circle,
  CircleCheck,
  CloudUpload,
  Contrast,
  Equal,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import type { Priority, StatusCategory } from '@karyavali/shared';

import { Icon, type IconSize } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import { BS } from '../strings';

/** Status type → shape (design-tokens §2.3): empty, half, full + check. */
export const STATUS_ICON: Record<StatusCategory, LucideIcon> = {
  open: Circle,
  in_progress: Contrast,
  done: CircleCheck,
};

export const STATUS_CLASS: Record<StatusCategory, string> = {
  open: 'text-status-not-started',
  in_progress: 'text-status-in-progress',
  done: 'text-status-done',
};

export function StatusIcon({
  category,
  size = 'sm',
}: {
  category: StatusCategory;
  size?: IconSize;
}) {
  return (
    <Icon as={STATUS_ICON[category]} size={size} scaleWithText className={STATUS_CLASS[category]} />
  );
}

/** Priority → distinct shape (design-tokens §2.4); colour is a second signal only. */
export const PRIORITY_ICON: Record<Priority, LucideIcon> = {
  urgent: ChevronsUp,
  high: ChevronUp,
  medium: Equal,
  low: ChevronDown,
};

export const PRIORITY_CLASS: Record<Priority, string> = {
  urgent: 'text-priority-urgent',
  high: 'text-priority-high',
  medium: 'text-priority-medium',
  low: 'text-priority-low',
};

export function PriorityIcon({ priority, size = 'sm' }: { priority: Priority; size?: IconSize }) {
  return (
    <Icon
      as={PRIORITY_ICON[priority]}
      size={size}
      scaleWithText
      className={PRIORITY_CLASS[priority]}
    />
  );
}

export function priorityLabel(priority: Priority | null | undefined): string {
  return BS.priority[priority ?? 'none'];
}

/** "Pending" chip shown instead of the short ID until sync (ux-spec F8, design-tokens §2.5). */
export function PendingChip() {
  return (
    <View
      className="flex-row items-center gap-1 rounded-badge bg-muted px-1.5 py-0.5"
      accessible
      accessibilityLabel={BS.card.pendingLabel}
    >
      <Icon as={CloudUpload} size="sm" scaleWithText className="text-muted-foreground" />
      <Text variant="footnote" className="text-muted-foreground">
        {BS.card.pending}
      </Text>
    </View>
  );
}

/** Tag pill: tinted background + darker text (design-tokens §2.6). */
export function TagPill({
  name,
  color,
  className,
}: {
  name: string;
  color: string;
  className?: string;
}) {
  const c = TAG_COLOR_CLASSES[color] ?? TAG_COLOR_CLASSES.gray!;
  return (
    <View className={cn('shrink rounded-full px-2 py-0.5', c.bg, className)}>
      <Text variant="footnote" className={cn('shrink', c.fg)} numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}

/** Literal class names so NativeWind can see them at build time. */
export const TAG_COLOR_CLASSES: Record<string, { fg: string; bg: string; dot: string }> = {
  gray: { fg: 'text-tag-gray-fg', bg: 'bg-tag-gray-bg', dot: 'bg-tag-gray-fg' },
  red: { fg: 'text-tag-red-fg', bg: 'bg-tag-red-bg', dot: 'bg-tag-red-fg' },
  orange: { fg: 'text-tag-orange-fg', bg: 'bg-tag-orange-bg', dot: 'bg-tag-orange-fg' },
  amber: { fg: 'text-tag-amber-fg', bg: 'bg-tag-amber-bg', dot: 'bg-tag-amber-fg' },
  green: { fg: 'text-tag-green-fg', bg: 'bg-tag-green-bg', dot: 'bg-tag-green-fg' },
  teal: { fg: 'text-tag-teal-fg', bg: 'bg-tag-teal-bg', dot: 'bg-tag-teal-fg' },
  blue: { fg: 'text-tag-blue-fg', bg: 'bg-tag-blue-bg', dot: 'bg-tag-blue-fg' },
  purple: { fg: 'text-tag-purple-fg', bg: 'bg-tag-purple-bg', dot: 'bg-tag-purple-fg' },
  pink: { fg: 'text-tag-pink-fg', bg: 'bg-tag-pink-bg', dot: 'bg-tag-pink-fg' },
};
