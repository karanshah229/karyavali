import { ArrowLeft, ChevronLeft, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * Header bar controls (audit P15, ux-spec §9.7a). Every create or edit screen that commits with
 * a button uses "Cancel" (HeaderTextButton) on the left, the title, and its primary text action
 * (HeaderTextButton `primary`) on the right. A step inside such a screen (a template page, a rule
 * part, an import step) shows HeaderBackButton instead of Cancel. Header icon actions use
 * HeaderIconButton. All are 48 pt targets in `--primary`.
 */

type PressableExtras = Omit<React.ComponentProps<typeof Pressable>, 'children' | 'onPress'>;

type HeaderTextButtonProps = PressableExtras & {
  label: string;
  onPress(): void;
  testID?: string;
  disabled?: boolean;
  /** The screen's primary action ("Create", "Save", "Add"): semibold. */
  primary?: boolean;
};

/** "Cancel", "Close" or the primary action, as text. */
export function HeaderTextButton({
  label,
  onPress,
  testID,
  disabled,
  primary,
  ...rest
}: HeaderTextButtonProps) {
  return (
    <Pressable
      {...rest}
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      className={cn(
        'min-h-12 min-w-12 items-center justify-center px-2 active:opacity-60',
        disabled && 'opacity-40',
      )}
    >
      <Text numberOfLines={1} className={cn('text-primary', primary && 'font-semibold')}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The platform's back glyph: "‹" on iOS, "←" on Android and the web (ux-spec §15). */
export const BACK_ICON: LucideIcon = Platform.OS === 'ios' ? ChevronLeft : ArrowLeft;

/**
 * Back arrow for a step inside one screen, drawn like the stack's own back button (icon only,
 * `headerBackButtonDisplayMode: 'minimal'`). `label` is what a screen reader hears.
 */
export function HeaderBackButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress(): void;
  testID?: string;
}) {
  return (
    <HeaderIconButton icon={BACK_ICON} label={label} onPress={onPress} testID={testID} leading />
  );
}

/** An icon action in the header: 24, `--primary`, 48 pt target (audit P15). */
export function HeaderIconButton({
  icon,
  label,
  onPress,
  testID,
  disabled,
  leading,
}: {
  icon: LucideIcon;
  label: string;
  onPress(): void;
  testID?: string;
  disabled?: boolean;
  /**
   * At the start of the bar: on iOS and Android the icon sits at the bar's edge inset, where the
   * native back arrow sits; the web header starts its left slot at the window edge, so there the
   * icon stays centred in its 48 pt box.
   */
  leading?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      className={cn(
        'size-12 justify-center active:opacity-60',
        leading && Platform.OS !== 'web' ? 'items-start' : 'items-center',
        disabled && 'opacity-40',
      )}
    >
      <Icon as={icon} size="lg" className="text-primary" />
    </Pressable>
  );
}
