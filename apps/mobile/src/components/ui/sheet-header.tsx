import { ArrowLeft, X } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { S } from '@/i18n';
import { cn } from '@/lib/utils';

export type SheetHeaderAction = {
  label: string;
  onPress(): void;
  disabled?: boolean;
  testID?: string;
  /** Screen-reader label when it should say more than the visible word. */
  accessibilityLabel?: string;
};

type SheetHeaderProps = {
  title: string;
  /** Muted line under the title ("You can view this project but not change it."). */
  description?: string | null;
  /** Shows the × at the end. Sheets that commit with a button keep it in `SheetFooter`. */
  onClose?: () => void;
  /** Screen-reader label of the × (default "Close"). */
  closeLabel?: string;
  closeTestID?: string;
  /**
   * A text action at the end instead of the × ("Done" in a picker that applies as you go, "Reset"
   * in a scaffold whose footer closes). One control at the end, never both.
   */
  action?: SheetHeaderAction;
  /** Leading back arrow: a step inside the sheet (ux-spec §15, pushes inside a sheet). */
  onBack?: () => void;
  backLabel?: string;
  backTestID?: string;
  titleTestID?: string;
  testID?: string;
  className?: string;
};

/**
 * The one sheet header (audit P16, KD-10.6; design-tokens §7.2). It sits under the grabber the
 * `Sheet` draws: the title on the left in `headline` at the 16 inset, wrapping at large text, then
 * one optional control at the end, either the × (`--primary`, 24, as every header icon, P8) or a
 * text action in `--primary`. A step inside the sheet adds a back arrow before the title. Menus
 * (`ActionSheet`, `OptionMenu`) use it with no control: a row or the scrim closes them.
 */
export function SheetHeader({
  title,
  description,
  onClose,
  closeLabel,
  closeTestID,
  action,
  onBack,
  backLabel,
  backTestID,
  titleTestID,
  testID,
  className,
}: SheetHeaderProps) {
  const trailing = action ? (
    <Pressable
      testID={action.testID}
      onPress={action.onPress}
      disabled={action.disabled}
      role="button"
      accessibilityLabel={action.accessibilityLabel ?? action.label}
      accessibilityState={{ disabled: !!action.disabled }}
      hitSlop={4}
      className={cn(
        'min-h-12 min-w-12 items-end justify-center pl-2 pr-3 active:opacity-60',
        action.disabled && 'opacity-40',
      )}
    >
      <Text className="font-semibold text-primary">{action.label}</Text>
    </Pressable>
  ) : onClose ? (
    <Pressable
      testID={closeTestID}
      onPress={onClose}
      role="button"
      accessibilityLabel={closeLabel ?? S.common.close}
      className="size-12 items-center justify-center rounded-full active:bg-accent"
    >
      <Icon as={X} size="lg" className="text-primary" />
    </Pressable>
  ) : null;

  return (
    <View testID={testID} className={cn('pb-1', className)}>
      <View
        className={cn(
          'min-h-12 flex-row items-center gap-1',
          onBack ? 'pl-1' : 'pl-4',
          trailing ? 'pr-1' : 'pr-4',
        )}
      >
        {onBack ? (
          <Pressable
            testID={backTestID}
            onPress={onBack}
            role="button"
            accessibilityLabel={backLabel ?? S.common.back}
            className="size-12 items-center justify-center rounded-full active:bg-accent"
          >
            <Icon as={ArrowLeft} size="lg" className="text-primary" />
          </Pressable>
        ) : null}
        <Text testID={titleTestID} variant="headline" role="heading" className="flex-1 py-2">
          {title}
        </Text>
        {trailing}
      </View>
      {description ? (
        <Text variant="muted" className="px-4 pb-1">
          {description}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The bottom of a sheet that commits (audit P16): the primary action as a full-width button, or a
 * row of two ("Reset" and the primary). It pads for the bottom safe area itself, so the content
 * above it does not. Stays below the scrolling body and rides on the keyboard with the sheet.
 */
export function SheetFooter({
  children,
  row = false,
  className,
  testID,
}: {
  children: React.ReactNode;
  /** Two buttons side by side (give each `className="flex-1"`). */
  row?: boolean;
  className?: string;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      className={cn('gap-2 px-4 pt-3', row && 'flex-row', className)}
      style={{ paddingBottom: insets.bottom + 12 }}
    >
      {children}
    </View>
  );
}
