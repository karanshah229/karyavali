import { Check, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type MenuOption = {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** Tailwind text colour class for the icon (status/priority colour). */
  iconClassName?: string;
  /**
   * A value to pick (true: the current one). It is applied at once, while the menu closes: a
   * question it may ask has to wait for `runAfterSheetsClose` itself.
   */
  checked?: boolean;
  destructive?: boolean;
  /** A second, muted line under the label (KD-39 "Remind Amit to finish it"). */
  description?: string;
  /** Shown dimmed and not choosable; the description says why (KD-39 "…again tomorrow"). */
  disabled?: boolean;
  testID?: string;
};

export type MenuSection = { title?: string; options: MenuOption[] };

export type MenuHandle = { present(): void; dismiss(): void };

type OptionMenuProps = {
  ref?: React.Ref<MenuHandle>;
  title: string;
  sections: MenuSection[];
  onSelect(key: string): void;
  /** The menu closed without a choice (scrim, back, swipe). */
  onCancel?: () => void;
  testID?: string;
};

/**
 * Pick-one menu (ux-spec §7 "Menu"): status, priority, ⋯ overflow. Rendered as a compact bottom
 * sheet on both platforms, because the app has no native menu module yet (candidate for a native
 * UIMenu / Material dropdown later; built here so it can be promoted to components/ui).
 *
 * Rows are 48 dp, show an icon + word (never colour alone), a check for the current value, and
 * destructive items last in red with their icon. Choosing closes the menu.
 */
export function OptionMenu({ ref, title, sections, onSelect, onCancel, testID }: OptionMenuProps) {
  const sheet = React.useRef<SheetRef>(null);
  const chose = React.useRef(false);
  const insets = useSafeAreaInsets();
  React.useImperativeHandle(ref, () => ({
    present: () => {
      chose.current = false;
      sheet.current?.present();
    },
    dismiss: () => sheet.current?.dismiss(),
  }));
  const choose = (option: MenuOption) => {
    chose.current = true;
    sheet.current?.dismiss();
    // A value shows at once (KD-92). Anything else may open a dialog or a sheet, which only shows
    // after the close animation (sheet-queue.ts).
    if (option.checked !== undefined) onSelect(option.key);
    else runAfterSheetsClose(() => onSelect(option.key));
  };
  return (
    <Sheet
      ref={sheet}
      accessibilityLabel={title}
      onDismiss={() => {
        if (!chose.current) onCancel?.();
      }}
    >
      <SheetView>
        <View testID={testID} style={{ paddingBottom: insets.bottom + 8 }}>
          <SheetHeader title={title} />
          {sections.map((section, i) => (
            <View
              key={section.title ?? `s${i}`}
              // The same section line as ActionSheet.
              className={cn(i > 0 && 'mt-1 border-t border-border pt-1')}
            >
              {section.title ? (
                <Text variant="section" role="heading" className="px-4 pb-1 pt-3">
                  {section.title}
                </Text>
              ) : null}
              {/* The rows' menu (web: menuitems need a role="menu" parent, axe). */}
              <View accessibilityRole="menu">
                {section.options.map((option) => (
                  <Pressable
                    key={option.key}
                    testID={option.testID}
                    onPress={option.disabled ? undefined : () => choose(option)}
                    disabled={option.disabled}
                    className={cn(
                      'min-h-12 flex-row items-center gap-3 px-4 py-3',
                      !option.disabled && 'active:bg-accent',
                    )}
                    android_ripple={option.disabled ? undefined : { borderless: false }}
                    accessibilityRole="menuitem"
                    accessibilityLabel={
                      option.description ? `${option.label}, ${option.description}` : option.label
                    }
                    accessibilityState={
                      option.checked !== undefined || option.disabled
                        ? {
                            ...(option.checked !== undefined ? { selected: option.checked } : {}),
                            ...(option.disabled ? { disabled: true } : {}),
                          }
                        : undefined
                    }
                  >
                    {option.icon ? (
                      <Icon
                        as={option.icon}
                        size="md"
                        scaleWithText
                        // Status and priority keep their colour; other leading icons are muted (O4).
                        className={
                          option.destructive
                            ? 'text-destructive'
                            : (option.iconClassName ?? 'text-muted-foreground')
                        }
                      />
                    ) : null}
                    {option.description ? (
                      <View className="flex-1">
                        <Text
                          className={cn(
                            option.destructive && 'text-destructive',
                            option.disabled && 'text-muted-foreground',
                          )}
                        >
                          {option.label}
                        </Text>
                        <Text variant="footnote" className="text-muted-foreground">
                          {option.description}
                        </Text>
                      </View>
                    ) : (
                      <Text
                        className={cn(
                          'flex-1',
                          option.destructive && 'text-destructive',
                          option.disabled && 'text-muted-foreground',
                        )}
                      >
                        {option.label}
                      </Text>
                    )}
                    {option.checked ? <Icon as={Check} size="md" className="text-primary" /> : null}
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </View>
      </SheetView>
    </Sheet>
  );
}
