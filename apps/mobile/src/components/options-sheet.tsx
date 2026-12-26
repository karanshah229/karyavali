import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListRow, ListSection } from '@/components/list-row';
import { Button } from '@/components/ui/button';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { SheetFooter, SheetHeader, type SheetHeaderAction } from '@/components/ui/sheet-header';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';

import { offsetIn, SheetSearchFocus, type Measurable } from './options-sheet-search';

/**
 * The one scaffold of the Filter and Sort sheets (audit F23 and P17, KD-10.7; ux-spec 9.9, J4):
 * `SheetHeader` with the title on the left, a scrolling body of sections on the raised sheet
 * surface, and either "Done" in the header (Sort: changes apply as you go) or `OptionsFooter`
 * (Filter: "Reset" · "Save filter" · "Show {n} tasks"). Sections: `ChoiceGroup` for a single
 * choice (a radio group of `ListRow`s), `ChipGroup` for a multi choice (chips in a filled group).
 * Every section is a filled group (radius 16, no outline) with its header at the row text inset.
 */
export function OptionsSheet({
  open,
  onClose,
  title,
  testID,
  done,
  footer,
  children,
}: {
  open: boolean;
  onClose(): void;
  title: string;
  /** On the scrolling body (`filters.sheet`, `sort.sheet`, `my-tasks.filter-sheet`). */
  testID?: string;
  /** Sort sheets: the "Done" text action in the header. */
  done?: SheetHeaderAction;
  /** Filter sheets: `OptionsFooter`. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);

  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const top = React.useRef<React.ComponentRef<typeof View>>(null);
  const searchBox = React.useRef<Measurable | null>(null);
  // Again when the body gets shorter: the keyboard comes up after the focus.
  const showSearchBox = React.useCallback(() => {
    if (!top.current || !searchBox.current) return;
    offsetIn(top.current, searchBox.current, (y) =>
      scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }),
    );
  }, []);
  const onSearchFocus = React.useCallback(
    (box: Measurable | null) => {
      searchBox.current = box;
      showSearchBox();
    },
    [showSearchBox],
  );

  return (
    <Sheet ref={ref} onDismiss={onClose} maxHeight={0.85} accessibilityLabel={title}>
      <SheetHeader title={title} action={done} />
      <ScrollView
        ref={scroll}
        onLayout={showSearchBox}
        keyboardShouldPersistTaps="handled"
        testID={testID}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{
          gap: 24,
          paddingHorizontal: 16,
          paddingTop: 8,
          // The footer pads for the bottom safe area; without one the body does.
          paddingBottom: footer ? 16 : insets.bottom + 16,
        }}
      >
        <View ref={top} collapsable={false} className="absolute left-0 top-0" />
        <SheetSearchFocus value={onSearchFocus}>{children}</SheetSearchFocus>
      </ScrollView>
      {footer}
    </Sheet>
  );
}

export type Choice<K extends string> = {
  key: K;
  label: string;
  testID?: string;
  /** Spoken label when the visible one repeats another section's ("Group by priority"). */
  accessibilityLabel?: string;
};

/**
 * A single choice (audit P17): a radio group of `ListRow`s in one filled group, the check on the
 * chosen row. `title` is the section header and the group's label.
 */
export function ChoiceGroup<K extends string>({
  title,
  choices,
  value,
  onChange,
  testID,
}: {
  title: string;
  choices: readonly Choice<K>[];
  value: K | null;
  onChange(key: K): void;
  testID?: string;
}) {
  return (
    <View testID={testID} role="radiogroup" accessibilityLabel={title}>
      <ListSection header={title}>
        {choices.map((c) => (
          <ListRow
            key={c.key}
            testID={c.testID}
            title={c.label}
            accessibilityLabel={c.accessibilityLabel}
            selected={value === c.key}
            selectionRole="radio"
            onPress={() => onChange(c.key)}
          />
        ))}
      </ListSection>
    </View>
  );
}

/**
 * A multi choice (audit P17): `Chip`s wrapped in one filled group, 16 in from its edges so the
 * chips line up with the header and with row text in the other groups.
 */
export function ChipGroup({
  title,
  children,
  testID,
}: {
  title: string;
  children: React.ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} className="gap-stack">
      <Text variant="section" role="heading" className="px-gutter">
        {title}
      </Text>
      <View className="flex-row flex-wrap gap-2 rounded-group bg-card px-gutter py-3">
        {children}
      </View>
    </View>
  );
}

type FooterAction = {
  label: string;
  onPress(): void;
  disabled?: boolean;
  accessibilityLabel?: string;
};

/**
 * Footer of every Filter sheet: "Reset" and "Save filter" as text buttons, then the primary
 * "Show {n} tasks" (live count, read out as it changes) that closes the sheet. One row; at large
 * text or in long languages the primary wraps onto its own full-width line.
 */
export function OptionsFooter({
  reset,
  save,
  show,
}: {
  reset: FooterAction;
  /** Saved filters (12.14): absent where a place has none (Search). */
  save?: FooterAction;
  show: FooterAction;
}) {
  return (
    <SheetFooter className="flex-row flex-wrap items-center">
      <Button variant="ghost" testID={TestIds.filters.reset} onPress={reset.onPress}>
        <Text>{reset.label}</Text>
      </Button>
      {save ? (
        <Button
          variant="ghost"
          testID={TestIds.savedFilters.save}
          disabled={save.disabled}
          onPress={save.onPress}
        >
          <Text className="text-primary">{save.label}</Text>
        </Button>
      ) : null}
      <Button
        className="grow basis-40"
        testID={TestIds.filters.show}
        onPress={show.onPress}
        accessibilityLabel={show.accessibilityLabel}
      >
        <Text accessibilityLiveRegion="polite">{show.label}</Text>
      </Button>
    </SheetFooter>
  );
}
