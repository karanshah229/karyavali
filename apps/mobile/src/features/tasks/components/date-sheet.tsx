import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Calendar, CalendarRange, ChevronRight, Clock, Repeat } from 'lucide-react-native';
import * as React from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { presetRule, type Recurrence } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { runAfterSheetsClose, Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';
import { SheetHeader } from '@/components/ui/sheet-header';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { useColorScheme } from '@/hooks/use-color-scheme';

import { CustomRepeatPage, RepeatPage, type RepeatChoice } from './repeat-pages';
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
import {
  dueInfoFromLocal,
  recurrenceFor,
  repeatTimeZone,
  ruleFromDraft,
  type CustomDraft,
  repeatSummary,
} from '../domain/repeat';
import { m3Strings as M } from '../m3-strings';
import { taskStrings as T } from '../strings';

export type DateKind = 'due' | 'start';

export type DateSheetOpen = {
  kind: DateKind;
  valueMs: number | null;
  hasTime: boolean;
  /** The other date (due date when editing the start date), for the "after" warning. */
  otherMs?: number | null;
  /**
   * M3 (12A.14): the Due date sheet shows a "Repeat" row (T21/T22) when given. `editable: false`
   * (Viewers) hides it. `page: 'repeat'` opens straight on T21 (Add details > Repeat).
   */
  repeat?: { current: Recurrence | null; taskId: string; editable: boolean };
  page?: 'root' | 'repeat';
  /** M4 field variant (12B.5): header = the field name, date only (no time, no Repeat). */
  field?: { title: string };
  /**
   * KD-60: the date is for several tasks. `move` adds the row that moves their dates by days
   * instead; `note` says what happens to tasks that have a time.
   */
  several?: { move: { label: string; onPress(): void } | null; note: string | null };
};

export type DateSheetHandle = { present(open: DateSheetOpen): void };

type DateSheetProps = {
  ref?: React.Ref<DateSheetHandle>;
  onApply(kind: DateKind, valueMs: number | null, hasTime: boolean): void;
  /** M3: set (a Recurrence) or stop (null) the repeat chosen in T21/T22. */
  onRepeat?(recurrence: Recurrence | null): void;
  /** Injected clock for tests. */
  now?: () => number;
};

/**
 * T5 Date picker (sheet): quick options (apply and close), the platform calendar (iOS inline
 * UIDatePicker; Android Material 3 date dialog from a row, since it cannot be embedded), and an
 * optional time ("Add a time", off by default: date-only due dates, A7).
 */
export function DateSheet({ ref, onApply, onRepeat, now = Date.now }: DateSheetProps) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const { colors, colorScheme } = useColorScheme();
  const [draft, setDraft] = React.useState<DateSheetOpen>({
    kind: 'due',
    valueMs: null,
    hasTime: false,
  });
  const [page, setPage] = React.useState<'root' | 'repeat' | 'custom'>('root');
  // The due date as last written (to know whether a repeat choice must write the date first).
  const [base, setBase] = React.useState<{ valueMs: number | null; hasTime: boolean }>({
    valueMs: null,
    hasTime: false,
  });

  React.useImperativeHandle(ref, () => ({
    present: (open) => {
      setDraft(open);
      setBase({ valueMs: open.valueMs, hasTime: open.hasTime });
      setPage(open.page === 'repeat' && open.repeat?.editable ? 'repeat' : 'root');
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

  const title = draft.field
    ? draft.field.title
    : draft.kind === 'due'
      ? T.date.dueTitle
      : T.date.startTitle;

  // ---- M3 repeat (T21 / T22) ----
  const repeat = draft.kind === 'due' && onRepeat ? (draft.repeat ?? null) : null;
  const tz = repeatTimeZone();
  const labelDue = dueInfoFromLocal(draft.valueMs ?? dateOnly(nowMs), draft.hasTime);
  /** Writes the due date a repeat needs: today when there is none, else the edited one. */
  const ensureDue = () => {
    const valueMs = draft.valueMs ?? dateOnly(nowMs);
    const hasTime = draft.valueMs == null ? false : draft.hasTime;
    if (valueMs !== base.valueMs || hasTime !== base.hasTime) {
      onApply('due', valueMs, hasTime);
      setBase({ valueMs, hasTime });
      setDraft((d) => ({ ...d, valueMs, hasTime }));
    }
    return dueInfoFromLocal(valueMs, hasTime);
  };
  const setRepeat = (next: Recurrence | null) => {
    onRepeat?.(next);
    setDraft((d) => (d.repeat ? { ...d, repeat: { ...d.repeat, current: next } } : d));
    setPage('root');
  };
  const chooseRepeat = (choice: RepeatChoice) => {
    if (!repeat) return;
    if (choice === 'never') {
      setRepeat(null);
      return;
    }
    const due = ensureDue();
    setRepeat(
      recurrenceFor({
        rule: presetRule(choice, due, tz, repeat.current?.basis ?? 'due'),
        due,
        taskId: repeat.taskId,
        current: repeat.current,
      }),
    );
  };
  const chooseBasis = (basis: 'due' | 'completion') => {
    const current = repeat?.current;
    if (!repeat || !current || current.basis === basis) return;
    const due = ensureDue();
    const next = recurrenceFor({
      rule: { ...current, basis },
      due,
      taskId: repeat.taskId,
      current,
    });
    onRepeat?.(next);
    setDraft((d) => (d.repeat ? { ...d, repeat: { ...d.repeat, current: next } } : d));
  };
  const applyCustom = (custom: CustomDraft) => {
    if (!repeat) return;
    const due = ensureDue();
    setRepeat(
      recurrenceFor({
        rule: ruleFromDraft(custom, repeat.current?.basis ?? 'due', tz),
        due,
        taskId: repeat.taskId,
        current: repeat.current,
      }),
    );
  };

  if (repeat && page !== 'root') {
    return (
      <Sheet ref={sheet} accessibilityLabel={M.repeat.title}>
        <SheetView>
          <View className="gap-3 px-4" style={{ paddingBottom: insets.bottom + 12 }}>
            {page === 'repeat' ? (
              <RepeatPage
                due={labelDue}
                hasDue={draft.valueMs != null}
                tz={tz}
                current={repeat.current}
                onBack={() => setPage('root')}
                onChoose={chooseRepeat}
                onBasis={chooseBasis}
                onCustom={() => setPage('custom')}
              />
            ) : (
              <CustomRepeatPage
                due={labelDue}
                tz={tz}
                current={repeat.current}
                nowMs={nowMs}
                onBack={() => setPage('repeat')}
                onDone={applyCustom}
              />
            )}
          </View>
        </SheetView>
      </Sheet>
    );
  }

  const openAndroid = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      mode,
      title: mode === 'date' ? title : T.date.addTime,
      value: new Date(selected),
      onValueChange: (_e, picked) => (mode === 'date' ? setDay(picked) : setTime(picked)),
    });

  return (
    <Sheet ref={sheet} accessibilityLabel={title}>
      <SheetView testID={TestIds.datePicker.sheet}>
        {/* A picker: "Done" applies the choice; the scrim or Back leaves it unchanged. */}
        <SheetHeader
          title={title}
          action={{
            label: T.date.done,
            onPress: () => apply(draft.valueMs, draft.hasTime),
            testID: TestIds.datePicker.done,
          }}
        />
        <View className="gap-3 px-4" style={{ paddingBottom: insets.bottom + 12 }}>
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

          {repeat?.editable ? (
            <ListSection>
              <ListRow
                testID={TestIds.repeat.row}
                icon={Repeat}
                title={M.repeat.row}
                value={repeat.current ? repeatSummary(repeat.current) : M.repeat.never}
                onPress={() => setPage('repeat')}
                accessibilityLabel={`${M.repeat.row}, ${
                  repeat.current ? repeatSummary(repeat.current) : M.repeat.never
                }`}
                trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />}
              />
            </ListSection>
          ) : null}

          {draft.field ? null : (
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
          )}
          {draft.hasTime && !draft.field ? (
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

          {draft.several?.move ? (
            <ListSection>
              <ListRow
                testID={TestIds.datePicker.moveByDays}
                icon={CalendarRange}
                title={draft.several.move.label}
                onPress={() => {
                  close();
                  runAfterSheetsClose(draft.several?.move?.onPress ?? (() => {}));
                }}
                trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />}
              />
            </ListSection>
          ) : null}
          {draft.several?.note && !draft.hasTime ? (
            <Text variant="footnote" className="text-muted-foreground">
              {draft.several.note}
            </Text>
          ) : null}

          {repeat?.current ? (
            <Text
              testID={TestIds.repeat.stopsNote}
              variant="footnote"
              className="text-muted-foreground"
            >
              {M.repeat.stopsNote}
            </Text>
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
    <ListSection>
      <ListRow
        testID={testID}
        icon={icon}
        title={value}
        onPress={onPress}
        accessibilityLabel={`${label}, ${value}`}
      />
    </ListSection>
  );
}
