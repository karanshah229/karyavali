import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Calendar, Clock } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';

import {
  dateOnly,
  dayDiff,
  defaultTime,
  formatDate,
  formatTime,
  presetDate,
  withTime,
  type DatePreset,
} from '../domain/dates';
import { taskStrings as T } from '../strings';

export type DateKind = 'due' | 'start';

export type DateSheetOpen = {
  kind: DateKind;
  valueMs: number | null;
  hasTime: boolean;
  /** The other date (due date when editing the start date), for the "after" warning. */
  otherMs?: number | null;
};

export type DateSheetHandle = { present(open: DateSheetOpen): void };

type DateSheetProps = {
  ref?: React.Ref<DateSheetHandle>;
  onApply(kind: DateKind, valueMs: number | null, hasTime: boolean): void;
  /** Injected clock for tests. */
  now?: () => number;
};

/**
 * T5 Date picker (sheet): quick options (apply and close), the platform calendar (iOS inline
 * UIDatePicker; Android Material 3 date dialog from a row, since it cannot be embedded), and an
 * optional time ("Add a time", off by default: date-only due dates, A7).
 */
export function DateSheet({ ref, onApply, now = Date.now }: DateSheetProps) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const { colors, colorScheme } = useColorScheme();
  const [draft, setDraft] = React.useState<DateSheetOpen>({
    kind: 'due',
    valueMs: null,
    hasTime: false,
  });

  React.useImperativeHandle(ref, () => ({
    present: (open) => {
      setDraft(open);
      sheet.current?.present();
    },
  }));

  const close = () => sheet.current?.dismiss();
  const apply = (valueMs: number | null, hasTime: boolean) => {
    onApply(draft.kind, valueMs, valueMs == null ? false : hasTime);
    close();
  };
  const choosePreset = (preset: DatePreset) => {
    const day = presetDate(preset, now());
    apply(
      draft.hasTime && draft.valueMs != null ? withTime(day, draft.valueMs) : day,
      draft.hasTime,
    );
  };

  const nowMs = now();
  const selected = draft.valueMs ?? dateOnly(nowMs);
  const setDay = (picked: Date) =>
    setDraft((d) => ({
      ...d,
      valueMs:
        d.hasTime && d.valueMs != null
          ? withTime(picked.getTime(), d.valueMs)
          : dateOnly(picked.getTime()),
    }));
  const setTime = (picked: Date) =>
    setDraft((d) => ({ ...d, valueMs: withTime(d.valueMs ?? dateOnly(nowMs), picked.getTime()) }));
  const toggleTime = (on: boolean) =>
    setDraft((d) => {
      const day = d.valueMs ?? dateOnly(nowMs);
      return { ...d, hasTime: on, valueMs: on ? defaultTime(day) : dateOnly(day) };
    });

  const startAfterDue =
    draft.kind === 'start' &&
    draft.valueMs != null &&
    draft.otherMs != null &&
    dayDiff(draft.otherMs, draft.valueMs) > 0;

  const title = draft.kind === 'due' ? T.date.dueTitle : T.date.startTitle;

  const openAndroid = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      mode,
      design: 'material',
      title: mode === 'date' ? title : T.date.addTime,
      value: new Date(selected),
      onValueChange: (_e, picked) => (mode === 'date' ? setDay(picked) : setTime(picked)),
    });

  return (
    <Sheet ref={sheet} accessibilityLabel={title}>
      <SheetView>
        <View
          testID={TestIds.datePicker.sheet}
          className="gap-3 px-4"
          style={{ paddingBottom: insets.bottom + 12 }}
        >
          <View className="flex-row items-center justify-between">
            <Text variant="title3">{title}</Text>
            <Button
              variant="ghost"
              testID={TestIds.datePicker.done}
              onPress={() => apply(draft.valueMs, draft.hasTime)}
            >
              <Text className="text-primary">{T.date.done}</Text>
            </Button>
          </View>

          <View className="flex-row flex-wrap gap-2">
            <QuickOption
              testID={TestIds.datePicker.today}
              label={T.date.today}
              onPress={() => choosePreset('today')}
            />
            <QuickOption
              testID={TestIds.datePicker.tomorrow}
              label={T.date.tomorrow}
              onPress={() => choosePreset('tomorrow')}
            />
            <QuickOption
              testID={TestIds.datePicker.nextWeek}
              label={T.date.nextWeek}
              onPress={() => choosePreset('nextWeek')}
            />
            <QuickOption
              testID={TestIds.datePicker.noDate}
              label={T.date.noDate}
              onPress={() => apply(null, false)}
            />
          </View>

          {Platform.OS === 'ios' ? (
            <DateTimePicker
              testID={TestIds.datePicker.calendar}
              value={new Date(selected)}
              mode="date"
              display="inline"
              accentColor={colors.primary}
              themeVariant={colorScheme}
              onValueChange={(_e, picked) => setDay(picked)}
            />
          ) : (
            <PickerRow
              testID={TestIds.datePicker.calendar}
              icon={Calendar}
              label={title}
              value={draft.valueMs == null ? T.date.noDate : formatDate(draft.valueMs, nowMs)}
              onPress={() => openAndroid('date')}
            />
          )}

          <View className="min-h-12 flex-row items-center justify-between gap-3">
            <Text nativeID="date-picker-time-label" className="flex-1">
              {T.date.addTime}
            </Text>
            <Switch
              testID={TestIds.datePicker.timeToggle}
              checked={draft.hasTime}
              onCheckedChange={toggleTime}
              accessibilityLabel={T.date.addTime}
            />
          </View>
          {draft.hasTime ? (
            Platform.OS === 'ios' ? (
              <DateTimePicker
                testID={TestIds.datePicker.time}
                value={new Date(selected)}
                mode="time"
                display="compact"
                accentColor={colors.primary}
                themeVariant={colorScheme}
                onValueChange={(_e, picked) => setTime(picked)}
              />
            ) : (
              <PickerRow
                testID={TestIds.datePicker.time}
                icon={Clock}
                label={T.date.addTime}
                value={formatTime(selected)}
                onPress={() => openAndroid('time')}
              />
            )
          ) : null}

          {startAfterDue ? (
            <Text
              testID={TestIds.datePicker.startAfterDue}
              variant="footnote"
              className="text-warning"
              accessibilityLiveRegion="polite"
              role="alert"
            >
              {T.date.startAfterDue}
            </Text>
          ) : null}
        </View>
      </SheetView>
    </Sheet>
  );
}

function QuickOption({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress(): void;
  testID: string;
}) {
  return (
    <Button variant="secondary" testID={testID} onPress={onPress} className="min-h-12 rounded-full">
      <Text>{label}</Text>
    </Button>
  );
}

function PickerRow({
  icon,
  label,
  value,
  onPress,
  testID,
}: {
  icon: typeof Calendar;
  label: string;
  value: string;
  onPress(): void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 rounded-lg bg-secondary px-3 py-3 active:bg-accent"
      android_ripple={{ borderless: false }}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
    >
      <Icon as={icon} size={20} className="text-primary" />
      <Text className="flex-1">{value}</Text>
    </Pressable>
  );
}
