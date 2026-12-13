import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Check, ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import {
  presetOf,
  recurrenceSummary,
  type DueInfo,
  type Recurrence,
  type RecurrenceRule,
  type Weekday,
} from '@karyavali/shared';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { localDayKey } from '@/data/dates';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, plural } from '@/i18n';
import { cn } from '@/lib/utils';

import { formatDayMonth } from '../domain/dates';
import {
  clampCount,
  clampInterval,
  dayLong,
  dayShort,
  draftFrom,
  draftSummary,
  FIXED_PRESETS,
  monthOptionLabels,
  presetLabel,
  toggleWeekday,
  unitWord,
  weekdayOrder,
  type CustomDraft,
  type RepeatUnit,
} from '../domain/repeat';
import { workDateMs } from '../domain/time-spent';
import { m3Strings as M } from '../m3-strings';

export type RepeatChoice = 'never' | (typeof FIXED_PRESETS)[number];

/**
 * T21 Repeat (inside T5): single choice with labels built from the due date, "Count from" when a
 * repeat is set, and the "Sets the due date to today." note when there is no due date yet.
 */
export function RepeatPage({
  due,
  hasDue,
  tz,
  current,
  onBack,
  onChoose,
  onBasis,
  onCustom,
}: {
  /** The due date the labels use (today when the task has none). */
  due: DueInfo;
  hasDue: boolean;
  tz: string;
  current: Recurrence | null;
  onBack(): void;
  onChoose(choice: RepeatChoice): void;
  onBasis(basis: RecurrenceRule['basis']): void;
  onCustom(): void;
}) {
  const checked = presetOf(current, hasDue ? due : null);
  const options: { key: RepeatChoice; label: string; subtitle?: string }[] = [
    { key: 'never', label: M.repeat.never },
    ...FIXED_PRESETS.map((p) => ({
      key: p,
      label: presetLabel(p, due, tz),
      subtitle: p === 'weekdays' ? M.repeat.weekdaysSubtitle : undefined,
    })),
  ];
  return (
    <View testID={TestIds.repeat.screen} className="gap-2">
      <PageHeader title={M.repeat.title} backTestID={TestIds.repeat.back} onBack={onBack} />
      <View role="radiogroup" className="overflow-hidden rounded-lg bg-secondary">
        {options.map((o) => (
          <ChoiceRow
            key={o.key}
            testID={TestIds.repeat.option(o.key)}
            label={o.label}
            subtitle={o.subtitle}
            checked={checked === o.key}
            onPress={() => onChoose(o.key)}
          />
        ))}
        <ChoiceRow
          testID={TestIds.repeat.option('custom')}
          label={M.repeat.custom}
          subtitle={checked === 'custom' && current ? recurrenceSummary(current) : undefined}
          checked={checked === 'custom'}
          chevron
          onPress={onCustom}
        />
      </View>
      {!hasDue ? (
        <Text
          testID={TestIds.repeat.setsTodayNote}
          variant="footnote"
          className="px-1 text-muted-foreground"
        >
          {M.repeat.setsToday}
        </Text>
      ) : null}
      {current ? (
        <View className="gap-1 pt-2">
          <Text variant="section" role="heading" className="px-1">
            {M.repeat.countFrom.toUpperCase()}
          </Text>
          <View role="radiogroup" className="overflow-hidden rounded-lg bg-secondary">
            <ChoiceRow
              testID={TestIds.repeat.basis('due')}
              label={M.repeat.basisDue}
              checked={current.basis === 'due'}
              onPress={() => onBasis('due')}
            />
            <ChoiceRow
              testID={TestIds.repeat.basis('completion')}
              label={M.repeat.basisCompletion}
              checked={current.basis === 'completion'}
              onPress={() => onBasis('completion')}
            />
          </View>
          <Text variant="footnote" className="px-1 text-muted-foreground">
            {M.repeat.basisFootnote}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const UNITS: RepeatUnit[] = ['day', 'week', 'month', 'year'];

/** T22 Custom repeat: every n units, weekdays / month mode, and how it ends. "Done" applies. */
export function CustomRepeatPage({
  due,
  tz,
  current,
  nowMs,
  onBack,
  onDone,
}: {
  due: DueInfo;
  tz: string;
  current: Recurrence | null;
  nowMs: number;
  onBack(): void;
  onDone(draft: CustomDraft): void;
}) {
  const { colors, colorScheme } = useColorScheme();
  const [draft, setDraft] = React.useState<CustomDraft>(() => draftFrom(current, due, tz, nowMs));
  const [endPicker, setEndPicker] = React.useState(false);
  const set = (patch: Partial<CustomDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const n = clampInterval(draft.interval);
  const month = monthOptionLabels(due, tz);
  const endMs = workDateMs(draft.endsOn) ?? nowMs;

  const pickEnd = () => {
    if (Platform.OS === 'android')
      DateTimePickerAndroid.open({
        mode: 'date',
        value: new Date(endMs),
        minimumDate: new Date(nowMs),
        onValueChange: (_e, picked) => set({ endsOn: localDayKey(picked.getTime()) }),
      });
    else setEndPicker((o) => !o);
  };

  return (
    <View testID={TestIds.repeat.customScreen} className="flex-shrink gap-2">
      <PageHeader
        title={M.repeat.customTitle}
        backTestID={TestIds.repeat.customBack}
        onBack={onBack}
        trailing={
          <Button variant="ghost" testID={TestIds.repeat.customDone} onPress={() => onDone(draft)}>
            <Text className="font-semibold text-primary">{M.repeat.done}</Text>
          </Button>
        }
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3 pb-2">
        <Text
          testID={TestIds.repeat.customSummary}
          variant="headline"
          accessibilityLiveRegion="polite"
        >
          {draftSummary(draft, due, tz)}
        </Text>

        <Text variant="section" role="heading">
          {M.repeat.every.toUpperCase()}
        </Text>
        <Stepper
          testID={TestIds.repeat.customInterval}
          value={n}
          label={fmt(M.repeat.intervalLabel, { n, unit: unitWord(draft.unit, n) })}
          text={String(n)}
          min={1}
          max={99}
          onChange={(v) => set({ interval: v })}
        />
        <View testID={TestIds.repeat.customUnit} className="flex-row flex-wrap gap-2">
          {UNITS.map((u) => (
            <Button
              key={u}
              testID={TestIds.repeat.customUnitOption(u)}
              variant={draft.unit === u ? 'default' : 'secondary'}
              className="min-h-12 rounded-full"
              accessibilityState={{ selected: draft.unit === u }}
              onPress={() => set({ unit: u })}
            >
              <Text>{unitWord(u, n)}</Text>
            </Button>
          ))}
        </View>

        {draft.unit === 'week' ? (
          <>
            <Text variant="section" role="heading">
              {M.repeat.on.toUpperCase()}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {weekdayOrder().map((d: Weekday) => {
                const on = draft.byWeekday.includes(d);
                return (
                  <Pressable
                    key={d}
                    testID={TestIds.repeat.customWeekday(d)}
                    onPress={() => set({ byWeekday: toggleWeekday(draft.byWeekday, d) })}
                    role="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={dayLong(d)}
                    className={cn(
                      'min-h-12 min-w-12 items-center justify-center rounded-full px-3',
                      on ? 'bg-primary' : 'bg-secondary',
                    )}
                  >
                    <Text className={on ? 'font-semibold text-primary-foreground' : undefined}>
                      {dayShort(d)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {draft.unit === 'month' ? (
          <SegmentedControl
            accessibilityLabel={M.repeat.on}
            value={draft.monthMode}
            onChange={(monthMode) => set({ monthMode })}
            options={[
              { value: 'day', label: month.day, testID: TestIds.repeat.customMonth('day') },
              {
                value: 'weekday',
                label: month.weekday,
                testID: TestIds.repeat.customMonth('weekday'),
              },
            ]}
          />
        ) : null}

        <Text variant="section" role="heading">
          {M.repeat.ends.toUpperCase()}
        </Text>
        <View role="radiogroup" className="overflow-hidden rounded-lg bg-secondary">
          <ChoiceRow
            testID={TestIds.repeat.customEnd('never')}
            label={M.repeat.endsNever}
            checked={draft.ends === 'never'}
            onPress={() => set({ ends: 'never' })}
          />
          <ChoiceRow
            testID={TestIds.repeat.customEnd('date')}
            label={M.repeat.endsOn}
            checked={draft.ends === 'on'}
            onPress={() => set({ ends: 'on' })}
          />
          <ChoiceRow
            testID={TestIds.repeat.customEnd('count')}
            label={M.repeat.endsAfter}
            checked={draft.ends === 'after'}
            onPress={() => set({ ends: 'after' })}
          />
        </View>
        {draft.ends === 'on' ? (
          <Pressable
            testID={TestIds.repeat.customEndDate}
            onPress={pickEnd}
            role="button"
            accessibilityLabel={`${M.repeat.endsOn}, ${formatDayMonth(endMs, nowMs)}`}
            className="min-h-12 flex-row items-center justify-between rounded-lg bg-secondary px-3 active:bg-accent"
          >
            <Text>{M.repeat.endsOn}</Text>
            <Text className="text-muted-foreground">{formatDayMonth(endMs, nowMs)}</Text>
          </Pressable>
        ) : null}
        {draft.ends === 'on' && endPicker && Platform.OS === 'ios' ? (
          <DateTimePicker
            value={new Date(endMs)}
            mode="date"
            display="inline"
            minimumDate={new Date(nowMs)}
            accentColor={colors.primary}
            themeVariant={colorScheme}
            onValueChange={(_e, picked) => set({ endsOn: localDayKey(picked.getTime()) })}
          />
        ) : null}
        {draft.ends === 'after' ? (
          <Stepper
            testID={TestIds.repeat.customEndCount}
            value={clampCount(draft.endsCount)}
            text={plural(clampCount(draft.endsCount), {
              one: M.repeat.timesOne,
              other: M.repeat.times,
            })}
            label={plural(clampCount(draft.endsCount), {
              one: M.repeat.timesOne,
              other: M.repeat.times,
            })}
            min={1}
            max={999}
            onChange={(v) => set({ endsCount: v })}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function PageHeader({
  title,
  backTestID,
  onBack,
  trailing,
}: {
  title: string;
  backTestID: string;
  onBack(): void;
  trailing?: React.ReactNode;
}) {
  return (
    <View className="min-h-12 flex-row items-center justify-between">
      <Pressable
        testID={backTestID}
        onPress={onBack}
        role="button"
        accessibilityLabel={M.repeat.back}
        className="min-h-12 min-w-12 flex-row items-center"
      >
        <Icon as={ChevronLeft} size={22} className="text-primary" />
        {Platform.OS === 'ios' ? <Text className="text-primary">{M.repeat.back}</Text> : null}
      </Pressable>
      <Text variant="headline" role="heading">
        {title}
      </Text>
      <View className="min-w-12 items-end">{trailing}</View>
    </View>
  );
}

function ChoiceRow({
  testID,
  label,
  subtitle,
  checked,
  chevron,
  onPress,
}: {
  testID: string;
  label: string;
  subtitle?: string;
  checked: boolean;
  chevron?: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      role="radio"
      accessibilityState={{ checked }}
      accessibilityLabel={subtitle ? `${label}, ${subtitle}` : label}
      className="min-h-12 flex-row items-center gap-3 border-b border-border px-3 py-2 active:bg-accent"
    >
      <View className="flex-1 gap-0.5">
        <Text>{label}</Text>
        {subtitle ? (
          <Text variant="footnote" className="text-muted-foreground">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {checked ? <Icon as={Check} size={18} className="text-primary" /> : null}
      {chevron ? <Icon as={ChevronRight} size={16} className="text-muted-foreground" /> : null}
    </Pressable>
  );
}

function Stepper({
  testID,
  value,
  text,
  label,
  min,
  max,
  onChange,
}: {
  testID: string;
  value: number;
  text: string;
  label: string;
  min: number;
  max: number;
  onChange(value: number): void;
}) {
  const dec = () => onChange(Math.max(min, value - 1));
  const inc = () => onChange(Math.min(max, value + 1));
  return (
    <View testID={testID} className="flex-row items-center gap-3">
      <Pressable
        testID={`${testID}-decrease`}
        onPress={dec}
        disabled={value <= min}
        role="button"
        accessibilityLabel={M.repeat.decrease}
        className={cn(
          'h-12 w-12 items-center justify-center rounded-full bg-secondary',
          value <= min && 'opacity-40',
        )}
      >
        <Icon as={Minus} size={20} className="text-foreground" />
      </Pressable>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${label}, ${M.repeat.adjustable}`}
        accessibilityValue={{ text }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? inc() : dec())}
        className="min-h-12 min-w-12 items-center justify-center"
      >
        <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
          {text}
        </Text>
      </View>
      <Pressable
        testID={`${testID}-increase`}
        onPress={inc}
        disabled={value >= max}
        role="button"
        accessibilityLabel={M.repeat.increase}
        className={cn(
          'h-12 w-12 items-center justify-center rounded-full bg-secondary',
          value >= max && 'opacity-40',
        )}
      >
        <Icon as={Plus} size={20} className="text-foreground" />
      </Pressable>
    </View>
  );
}
