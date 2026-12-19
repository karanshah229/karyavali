import * as React from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react-native';

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: { label: string; onPress(): void; testID?: string };
  testID?: string;
  titleTestID?: string;
};

/**
 * Props for a header button that does the same as the empty state's button ("Add field" twice):
 * while the empty state shows, screen readers skip the header copy so each control is announced
 * once (ux-spec §17; the spec gives both the same label).
 */
export function hiddenWhileEmpty(empty: boolean): {
  accessibilityElementsHidden?: boolean;
  importantForAccessibility?: 'no-hide-descendants';
} {
  return empty
    ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' }
    : {};
}

/**
 * Empty state pattern (ux-spec §9.5): the 56 `IconTile`, title, body, optional primary button.
 * Centred in the remaining space. No illustrations. Only for a screen (or a whole view) with
 * nothing to show; an empty group or panel inside a screen uses `EmptyRow` (audit P14).
 */
export function EmptyState({ icon, title, body, action, testID, titleTestID }: EmptyStateProps) {
  return (
    <View testID={testID} className="flex-1 items-center justify-center gap-3 px-8 py-8">
      <IconTile icon={icon} className="mb-1" />
      <Text testID={titleTestID} variant="title3" className="self-stretch text-center">
        {title}
      </Text>
      <Text variant="muted" className="self-stretch text-center">
        {body}
      </Text>
      {action ? (
        <Button className="mt-3 max-w-full" testID={action.testID} onPress={action.onPress}>
          <Text>{action.label}</Text>
        </Button>
      ) : null}
    </View>
  );
}

/**
 * One-line empty row inside a group or panel (ux-spec §9.5, audit P14): muted text at the row
 * inset (16 inside the group, so 32 from the screen edge, in line with the group header), 48
 * high. Put it in a `ListSection` or a `GroupItem` as the group's row; on its own it lines up
 * with group headers. Plain text for screen readers, like the empty states.
 */
export function EmptyRow({
  text,
  testID,
  className,
}: {
  text: string;
  testID?: string;
  className?: string;
}) {
  return (
    <View className={cn('min-h-12 justify-center px-gutter py-3', className)}>
      <Text testID={testID} variant="muted">
        {text}
      </Text>
    </View>
  );
}
