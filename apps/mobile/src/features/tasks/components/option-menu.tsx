import { Check, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type MenuOption = {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** Tailwind text colour class for the icon (status/priority colour). */
  iconClassName?: string;
  checked?: boolean;
  destructive?: boolean;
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
  const choose = (key: string) => {
    chose.current = true;
    sheet.current?.dismiss();
    // After the close animation, so a confirm dialog or sheet it opens is shown (sheet-queue.ts).
    runAfterSheetsClose(() => onSelect(key));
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
        <View testID={testID} className="pb-2" style={{ paddingBottom: insets.bottom + 8 }}>
          <Text variant="headline" role="heading" className="px-4 pb-2 pt-1">
            {title}
          </Text>
          {sections.map((section, i) => (
            <View
              key={section.title ?? `s${i}`}
              className={cn(i > 0 && 'mt-2 border-t border-border pt-2')}
            >
              {section.title ? (
                <Text variant="section" role="heading" className="px-4 pb-1 pt-1">
                  {section.title}
                </Text>
              ) : null}
              {/* The rows' menu (web: menuitems need a role="menu" parent, axe). */}
              <View accessibilityRole="menu">
                {section.options.map((option) => (
                  <Pressable
                    key={option.key}
                    testID={option.testID}
                    onPress={() => choose(option.key)}
                    className="min-h-12 flex-row items-center gap-3 px-4 py-3 active:bg-accent"
                    android_ripple={{ borderless: false }}
                    accessibilityRole="menuitem"
                    accessibilityLabel={option.label}
                    accessibilityState={
                      option.checked !== undefined ? { selected: option.checked } : undefined
                    }
                  >
                    {option.icon ? (
                      <Icon
                        as={option.icon}
                        size={20}
                        className={
                          option.destructive
                            ? 'text-destructive'
                            : (option.iconClassName ?? 'text-foreground')
                        }
                      />
                    ) : null}
                    <Text className={cn('flex-1', option.destructive && 'text-destructive')}>
                      {option.label}
                    </Text>
                    {option.checked ? <Icon as={Check} size={20} className="text-primary" /> : null}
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
