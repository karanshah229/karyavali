import { Check } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react-native';

export type SheetAction = {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** Last, red, with an icon; always followed by a confirmation (ux-spec §7). */
  destructive?: boolean;
  disabled?: boolean;
  /** Muted line under the label (e.g. why it is disabled). */
  detail?: string;
  /**
   * Radio-style menus (status picker): a value to pick, true for the current one. It is applied at
   * once, while the sheet closes: a question it may ask waits for `runAfterSheetsClose` itself.
   */
  checked?: boolean;
  onPress(): void;
  testID?: string;
};

export type SheetActionSection = { title?: string; actions: SheetAction[] };

type ControlledSheetProps = {
  open: boolean;
  onClose(): void;
  accessibilityLabel: string;
  children: React.ReactNode;
  testID?: string;
  snapPoints?: (string | number)[];
  /** See Sheet `portalHost` (alerts opened from inside the sheet). */
  portalHost?: string;
};

/**
 * A bottom sheet driven by an `open` prop instead of a ref. `onClose` runs when it is
 * dismissed by swipe, backdrop, Android back or code.
 */
export function ControlledSheet({
  open,
  onClose,
  accessibilityLabel,
  children,
  testID,
  snapPoints,
  portalHost,
}: ControlledSheetProps) {
  const ref = React.useRef<SheetRef>(null);
  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);
  return (
    <Sheet
      ref={ref}
      onDismiss={onClose}
      accessibilityLabel={accessibilityLabel}
      portalHost={portalHost}
      {...(snapPoints ? { snapPoints, enableDynamicSizing: false, fill: true } : {})}
    >
      {/*
        Snap points: the sheet is that tall and the content fills it (J19 opened collapsed when it
        only shrank). Otherwise it sizes to the content and shrinks to the max height, so a
        scrolling child can scroll (ActionSheet, people picker, add relation).
      */}
      <SheetView testID={testID} style={snapPoints ? styles.fill : styles.shrink}>
        {children}
      </SheetView>
    </Sheet>
  );
}

type ActionSheetProps = {
  open: boolean;
  onClose(): void;
  title?: string;
  /** Flat list of actions, or sections with headers (status picker grouped by type). */
  actions?: SheetAction[];
  sections?: SheetActionSection[];
  testID?: string;
  /** Optional text under the title (e.g. "You can view this project but not change it."). */
  message?: string;
  /** Optional muted line after the last action (why an action is missing). */
  footnote?: string;
};

/**
 * Menu as a bottom sheet (ux-spec §7 menus: overflow ⋯, card context menu, Move to). Each row is
 * a 48 dp button with icon and label at the 16 sheet inset (audit P16); the sheet closes before
 * the action runs. The title (`SheetHeader`) stays put and the rows scroll when they are taller
 * than the sheet's max height (long project pickers, import column targets). Sections after the
 * first get a line above them, with or without a title.
 */
export function ActionSheet({
  open,
  onClose,
  title,
  actions,
  sections,
  testID,
  message,
  footnote,
}: ActionSheetProps) {
  const insets = useSafeAreaInsets();
  const groups = sections ?? [{ actions: actions ?? [] }];
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={title ?? 'Menu'}
      testID={testID}
    >
      <View style={styles.shrink} className={title ? undefined : 'pt-1'}>
        {title ? <SheetHeader title={title} description={message} /> : null}
        {!title && message ? (
          <Text variant="muted" className="px-4 pb-2">
            {message}
          </Text>
        ) : null}
        <ScrollView
          testID={testID ? `${testID}-scroll` : undefined}
          style={styles.shrink}
          contentContainerStyle={{ paddingBottom: insets.bottom + 8 }}
          alwaysBounceVertical={false}
          keyboardShouldPersistTaps="handled"
        >
          {groups.map((group, gi) => (
            // A line between sections, as in OptionMenu (KD-5, audit F24: the project ⋯ menu's View
            // choices and its untitled project section read as one list without it).
            <View
              key={group.title ?? gi}
              testID={testID && gi > 0 ? `${testID}-divider-${gi}` : undefined}
              className={cn(gi > 0 && 'mt-1 border-t border-border pt-1')}
            >
              {group.title ? (
                <Text variant="section" role="heading" className="px-4 pb-1 pt-3">
                  {group.title}
                </Text>
              ) : null}
              {group.actions.map((action) => (
                <Pressable
                  key={action.key}
                  testID={action.testID}
                  disabled={action.disabled}
                  role={action.checked !== undefined ? 'radio' : 'button'}
                  accessibilityLabel={[action.label, action.detail].filter(Boolean).join(', ')}
                  accessibilityState={{
                    disabled: !!action.disabled,
                    ...(action.checked !== undefined ? { checked: action.checked } : {}),
                  }}
                  onPress={() => {
                    onClose();
                    // A value shows at once (KD-92). Anything else runs when the sheet has finished
                    // closing, so a dialog or sheet it opens is shown.
                    if (action.checked !== undefined) action.onPress();
                    else runAfterSheetsClose(action.onPress);
                  }}
                  android_ripple={{ borderless: false }}
                  className={cn(
                    'min-h-12 flex-row items-center gap-3 px-4 py-3 active:bg-accent',
                    action.disabled && 'opacity-40',
                  )}
                >
                  {action.icon ? (
                    <Icon
                      as={action.icon}
                      size="md"
                      scaleWithText
                      // Leading row icons are muted (O4), red on destructive rows.
                      className={action.destructive ? 'text-destructive' : 'text-muted-foreground'}
                    />
                  ) : null}
                  <View className="flex-1">
                    <Text className={cn(action.destructive && 'text-destructive')}>
                      {action.label}
                    </Text>
                    {action.detail ? <Text variant="muted">{action.detail}</Text> : null}
                  </View>
                  {action.checked ? <Icon as={Check} size="md" className="text-primary" /> : null}
                </Pressable>
              ))}
            </View>
          ))}
          {footnote ? (
            <Text variant="footnote" className="px-4 pb-1 pt-3 text-muted-foreground">
              {footnote}
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </ControlledSheet>
  );
}

const styles = StyleSheet.create({ shrink: { flexShrink: 1 }, fill: { flex: 1 } });
