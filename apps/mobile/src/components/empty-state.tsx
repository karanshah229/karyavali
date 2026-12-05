import * as React from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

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
 * Empty state pattern (ux-spec §9.5): icon in a 56 pt rounded tile tinted with the primary
 * colour, title, body, optional primary button. Centred in the remaining space. No illustrations.
 */
export function EmptyState({ icon, title, body, action, testID, titleTestID }: EmptyStateProps) {
  return (
    <View testID={testID} className="flex-1 items-center justify-center gap-3 px-8 py-8">
      <View className="mb-1 h-14 w-14 items-center justify-center rounded-xl bg-primary-tint">
        <Icon as={icon} size={28} className="text-primary" />
      </View>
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
