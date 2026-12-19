import { Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { layout, size } from '@/theme/tokens';

/** The FAB's distance from the content bottom (ux-spec §9.8). */
const FAB_BOTTOM = 16;

/**
 * Bottom padding for a list that scrolls under the FAB, so its last row (or "Add task") ends
 * clear of the button: the FAB's bottom offset, its 56 height and a 24 gap (`layout.groups`).
 * Every list on a screen with a FAB uses it (audit F22).
 */
export const FAB_CLEARANCE = FAB_BOTTOM + size.fab + layout.groups;

type FabProps = {
  /** "New task" / "New project" (ux-spec §9.8). */
  accessibilityLabel: string;
  onPress(): void;
  testID?: string;
  /** Extra space under the button, e.g. when the screen has no tab bar. */
  bottomOffset?: number;
};

/**
 * Floating "+" (ux-spec §9.8): 56 dp circle in brand primary, bottom-right, 16 dp from the edge
 * and above the tab bar (native tabs inset the screen, so 16 dp from the content bottom).
 * Place it last in the screen so it comes after the content in reading order (§17).
 */
export function Fab({ accessibilityLabel, onPress, testID, bottomOffset = 0 }: FabProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="button"
      accessibilityLabel={accessibilityLabel}
      className="absolute right-4 size-fab items-center justify-center rounded-pill bg-primary shadow-lg shadow-black/20 active:opacity-90"
      style={{ bottom: FAB_BOTTOM + bottomOffset }}
      android_ripple={{ borderless: true, radius: 28 }}
    >
      <Icon as={Plus} size={28} className="text-primary-foreground" />
    </Pressable>
  );
}
