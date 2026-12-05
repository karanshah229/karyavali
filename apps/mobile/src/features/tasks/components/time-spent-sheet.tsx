import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { Clock, X } from 'lucide-react-native';
import * as React from 'react';
import {
  AccessibilityInfo,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TIME_CHIPS, TIME_LOG_LIMITS } from '@karyavali/shared';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { localDayKey } from '@/data/dates';
import type { TimeLogDoc } from '@/data/time-logs';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import {
  checkDuration,
  digitsOnly,
  fieldsFor,
  fieldsMinutes,
  formatDuration,
  sortEntries,
  spokenDuration,
  timeSummary,
  workDateLabel,
  workDateMs,
  workDayKeys,
} from '../domain/time-spent';
import { m3Strings as M } from '../m3-strings';

const CHIP_KEY: Record<number, '15m' | '30m' | '1h' | '2h'> = {
  15: '15m',
  30: '30m',
  60: '1h',
  120: '2h',
};

export type TimeSpentPerson = { name: string; avatarUrl: string | null; dormant?: boolean };

export type TimeSpentBodyProps = {
  /** Live entries (null while loading). */
  entries: readonly TimeLogDoc[] | null;
  /** Server totals, used before the entries load. */
  task: { timeLoggedMinutes?: number; timeByPerson?: Record<string, number> };
  viewerId: string | null;
  /** Owner, Members and assignees log (12A.1); false = read-only (archived too). */
  canLog: boolean;
  person(personId: string): TimeSpentPerson;
  /** Entry ids whose last write was rejected. */
  errorIds: ReadonlySet<string>;
  onLog(input: { minutes: number; workDate: string; note: string | null }): string | null;
  onEdit(logId: string, changes: { minutes: number; workDate: string; note: string | null }): void;
  onDelete(logId: string): void;
  onRetry(logId: string): void;
  onDone(): void;
  now?: () => number;
};

/**
 * T20 body (ux-spec 12A.13): log form (chips set the fields, never add), total and per-person
 * lines (2+ people), and the entries list, newest work date first. Own entries: long-press (or the
 * screen-reader actions) shows "Edit" and "Delete". Pure: data comes in through props.
 */
export function TimeSpentBody({
  entries,
  task,
  viewerId,
  canLog,
  person,
  errorIds,
  onLog,
  onEdit,
  onDelete,
  onRetry,
  onDone,
  now = Date.now,
}: TimeSpentBodyProps) {
  const { colors, colorScheme } = useColorScheme();
  const nowMs = now();
  const days = workDayKeys(nowMs);
  const [hours, setHours] = React.useState('');
  const [minutes, setMinutes] = React.useState('');
  const [workDate, setWorkDate] = React.useState(days.today);
  const [note, setNote] = React.useState('');
  const [dateOpen, setDateOpen] = React.useState(false);
  const [iosPicker, setIosPicker] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [actionsFor, setActionsFor] = React.useState<string | null>(null);
  const [fresh, setFresh] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 1500);
    return () => clearTimeout(t);
  }, [fresh]);

  const total = fieldsMinutes(hours, minutes);
  const check = checkDuration(total);
  const sorted = entries ? sortEntries(entries) : [];
  const summary = timeSummary({ entries, task });
  const nameOf = (id: string) => (id === viewerId ? M.time.you : person(id).name || M.time.someone);

  const clear = () => {
    setHours('');
    setMinutes('');
    setNote('');
    setWorkDate(days.today);
    setEditing(null);
    setDateOpen(false);
    setIosPicker(false);
  };

  const submit = () => {
    if (check !== 'ok') return;
    const input = { minutes: total, workDate, note: note.trim() ? note.trim() : null };
    if (editing) {
      onEdit(editing, input);
      clear();
      return;
    }
    const id = onLog(input);
    clear();
    if (id) setFresh(id);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    AccessibilityInfo.announceForAccessibility(
      fmt(M.time.logged, {
        duration: formatDuration(total),
        total: formatDuration(summary.total + total),
      }),
    );
  };

  const startEdit = (entry: TimeLogDoc) => {
    const f = fieldsFor(entry.minutes);
    setHours(f.hours);
    setMinutes(f.minutes);
    setWorkDate(entry.workDate);
    setNote(entry.note ?? '');
    setEditing(entry.id);
    setActionsFor(null);
  };

  const confirmDelete = (entry: TimeLogDoc) => {
    setActionsFor(null);
    // Native alert: it shows above this sheet's modal on both platforms.
    Alert.alert(
      M.time.deleteTitle,
      fmt(M.time.deleteBody, {
        duration: formatDuration(entry.minutes),
        date: workDateLabel(entry.workDate, nowMs),
      }),
      [
        { text: M.time.cancel, style: 'cancel' },
        {
          text: M.time.deleteConfirm,
          style: 'destructive',
          onPress: () => {
            if (editing === entry.id) clear();
            onDelete(entry.id);
          },
        },
      ],
    );
  };

  const pickDate = () => {
    const maximumDate = new Date(nowMs);
    const value = new Date(workDateMs(workDate) ?? nowMs);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        mode: 'date',
        design: 'material',
        value,
        maximumDate,
        onValueChange: (_e, picked) => {
          setWorkDate(localDayKey(picked.getTime()));
          setDateOpen(false);
        },
      });
    } else setIosPicker(true);
  };

  const showTotal = summary.total > 0 || sorted.length > 0;

  return (
    <View testID={TestIds.timeSpent.sheet} className="flex-shrink">
      <View className="min-h-12 flex-row items-center justify-between px-4">
        <Text variant="title3" role="heading">
          {M.time.title}
        </Text>
        <Button variant="ghost" testID={TestIds.timeSpent.done} onPress={onDone}>
          <Text className="text-primary">{M.time.done}</Text>
        </Button>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3 px-4 pb-2">
        {canLog ? (
          <View className="gap-3">
            {editing ? (
              <View
                testID={TestIds.timeSpent.editingBar}
                className="min-h-12 flex-row items-center gap-2 rounded-lg bg-muted px-3"
              >
                <Text className="flex-1 font-semibold">{M.time.editing}</Text>
                <Pressable
                  testID={TestIds.timeSpent.editingCancel}
                  onPress={clear}
                  className="h-12 w-12 items-center justify-center"
                  role="button"
                  accessibilityLabel={M.time.cancelEditing}
                >
                  <Icon as={X} size={20} className="text-muted-foreground" />
                </Pressable>
              </View>
            ) : null}
            <View className="flex-row flex-wrap gap-2">
              {TIME_CHIPS.map((value) => (
                <Button
                  key={value}
                  variant="secondary"
                  testID={TestIds.timeSpent.chip(CHIP_KEY[value] ?? '15m')}
                  className="min-h-12 rounded-full"
                  accessibilityLabel={fmt(M.time.chipLabel, {
                    value: M.time.chipSpoken[value] ?? formatDuration(value),
                  })}
                  onPress={() => {
                    const f = fieldsFor(value);
                    setHours(f.hours);
                    setMinutes(f.minutes);
                  }}
                >
                  <Text>{formatDuration(value)}</Text>
                </Button>
              ))}
            </View>
            <View className="flex-row gap-3">
              <NumberField
                testID={TestIds.timeSpent.hoursInput}
                label={M.time.hours}
                value={hours}
                onChange={(t) => setHours(digitsOnly(t, 2))}
              />
              <NumberField
                testID={TestIds.timeSpent.minutesInput}
                label={M.time.minutes}
                value={minutes}
                onChange={(t) => {
                  const d = digitsOnly(t, 2);
                  setMinutes(d && Number(d) > 59 ? '59' : d);
                }}
              />
            </View>
            {check === 'too_long' ? (
              <Text
                testID={TestIds.timeSpent.limitError}
                variant="footnote"
                className="text-destructive"
                role="alert"
              >
                {M.time.limit}
              </Text>
            ) : null}
            <Pressable
              testID={TestIds.timeSpent.date}
              onPress={() => setDateOpen((o) => !o)}
              className="min-h-12 flex-row items-center justify-between rounded-lg bg-secondary px-3 active:bg-accent"
              role="button"
              accessibilityLabel={`${M.time.date}, ${workDateLabel(workDate, nowMs)}`}
              accessibilityState={{ expanded: dateOpen }}
            >
              <Text>{M.time.date}</Text>
              <Text className="text-muted-foreground">{workDateLabel(workDate, nowMs)}</Text>
            </Pressable>
            {dateOpen ? (
              <View className="flex-row flex-wrap gap-2">
                <DateOption
                  testID={TestIds.timeSpent.dateOption('today')}
                  label={M.time.today}
                  selected={workDate === days.today}
                  onPress={() => {
                    setWorkDate(days.today);
                    setDateOpen(false);
                  }}
                />
                <DateOption
                  testID={TestIds.timeSpent.dateOption('yesterday')}
                  label={M.time.yesterday}
                  selected={workDate === days.yesterday}
                  onPress={() => {
                    setWorkDate(days.yesterday);
                    setDateOpen(false);
                  }}
                />
                <DateOption
                  testID={TestIds.timeSpent.dateOption('pick')}
                  label={M.time.pickDate}
                  selected={workDate !== days.today && workDate !== days.yesterday}
                  onPress={pickDate}
                />
              </View>
            ) : null}
            {iosPicker && Platform.OS === 'ios' ? (
              <DateTimePicker
                value={new Date(workDateMs(workDate) ?? nowMs)}
                mode="date"
                display="inline"
                maximumDate={new Date(nowMs)}
                accentColor={colors.primary}
                themeVariant={colorScheme}
                onValueChange={(_e, picked) => setWorkDate(localDayKey(picked.getTime()))}
              />
            ) : null}
            <TextInput
              testID={TestIds.timeSpent.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder={M.time.notePlaceholder}
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel={M.time.note}
              maxLength={TIME_LOG_LIMITS.note}
              className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
            />
            <Button
              testID={TestIds.timeSpent.log}
              onPress={submit}
              disabled={check !== 'ok'}
              accessibilityState={{ disabled: check !== 'ok' }}
            >
              <Text>{editing ? M.time.save : M.time.log}</Text>
            </Button>
          </View>
        ) : null}

        {showTotal ? (
          <View className="gap-1 pt-2">
            <Text
              testID={TestIds.timeSpent.total}
              variant="section"
              role="heading"
              accessibilityLabel={fmt(M.time.totalLabel, { value: spokenDuration(summary.total) })}
            >
              {fmt(M.time.totalHeader, { duration: formatDuration(summary.total) })}
            </Text>
            {summary.people.length >= 2
              ? summary.people.map((p) => (
                  <Text
                    key={p.personId}
                    testID={TestIds.timeSpent.person(p.personId)}
                    variant="subhead"
                    className="text-muted-foreground"
                    accessibilityLabel={fmt(M.time.personLabel, {
                      name: nameOf(p.personId),
                      duration: spokenDuration(p.minutes),
                    })}
                  >
                    {`${nameOf(p.personId)} · ${formatDuration(p.minutes)}`}
                  </Text>
                ))
              : null}
          </View>
        ) : null}

        {entries === null ? (
          <View testID={TestIds.timeSpent.skeleton} className="gap-2 pt-2">
            {[0, 1].map((i) => (
              <View key={i} className="min-h-12 flex-row items-center gap-3">
                <Skeleton className="size-6 rounded-full" />
                <Skeleton className="h-4 flex-1" />
              </View>
            ))}
          </View>
        ) : sorted.length > 0 ? (
          <View className="gap-1 pt-2">
            <Text variant="section" role="heading">
              {M.time.entries.toUpperCase()}
            </Text>
            {sorted.map((entry) => {
              const mine = entry.personId === viewerId;
              const who = person(entry.personId);
              const date = workDateLabel(entry.workDate, nowMs);
              const failed = errorIds.has(entry.id);
              return (
                <View key={entry.id}>
                  <Pressable
                    testID={TestIds.timeSpent.entry(entry.id)}
                    onLongPress={mine ? () => setActionsFor(entry.id) : undefined}
                    disabled={!mine}
                    className={cn(
                      'min-h-12 flex-row items-start gap-3 rounded-lg px-1 py-2',
                      fresh === entry.id && 'bg-primary-tint',
                      editing === entry.id && 'bg-muted',
                    )}
                    accessible
                    accessibilityLabel={[
                      fmt(M.time.entryLabel, {
                        name: nameOf(entry.personId),
                        duration: spokenDuration(entry.minutes),
                        date,
                      }),
                      entry.note,
                      entry.pending ? M.time.waiting : null,
                    ]
                      .filter(Boolean)
                      .join('. ')}
                    accessibilityActions={
                      mine && canLog
                        ? [
                            { name: 'edit', label: M.time.edit },
                            { name: 'delete', label: M.time.delete },
                          ]
                        : undefined
                    }
                    onAccessibilityAction={(e) => {
                      if (e.nativeEvent.actionName === 'edit') startEdit(entry);
                      else if (e.nativeEvent.actionName === 'delete') confirmDelete(entry);
                    }}
                  >
                    <PersonAvatar
                      name={who.name}
                      uri={who.avatarUrl}
                      dormant={who.dormant}
                      size="sm"
                    />
                    <View className="flex-1 gap-0.5">
                      <View className="flex-row flex-wrap items-center gap-x-2">
                        <Text className="font-semibold">{formatDuration(entry.minutes)}</Text>
                        <Text variant="subhead" className="text-muted-foreground">
                          {date}
                        </Text>
                        {entry.pending ? (
                          <View className="flex-row items-center gap-1">
                            <Icon as={Clock} size={12} className="text-muted-foreground" />
                            <Text variant="footnote" className="text-muted-foreground">
                              {M.time.waiting}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {entry.note ? (
                        <Text variant="subhead" numberOfLines={2}>
                          {entry.note}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                  {actionsFor === entry.id && mine && canLog ? (
                    <View className="flex-row gap-2 pb-2 pl-10">
                      <Button
                        variant="secondary"
                        testID={TestIds.timeSpent.entryEdit}
                        onPress={() => startEdit(entry)}
                      >
                        <Text>{M.time.edit}</Text>
                      </Button>
                      <Button
                        variant="secondary"
                        testID={TestIds.timeSpent.entryDelete}
                        onPress={() => confirmDelete(entry)}
                      >
                        <Text className="text-destructive">{M.time.delete}</Text>
                      </Button>
                    </View>
                  ) : null}
                  {failed ? (
                    <View
                      testID={TestIds.timeSpent.error(entry.id)}
                      className="flex-row flex-wrap items-center gap-2 pb-2 pl-10"
                      role="alert"
                    >
                      <Text variant="footnote" className="text-destructive">
                        {M.time.rejected}
                      </Text>
                      <Button variant="link" onPress={() => onRetry(entry.id)}>
                        <Text>{M.time.tryAgain}</Text>
                      </Button>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function NumberField({
  testID,
  label,
  value,
  onChange,
}: {
  testID: string;
  label: string;
  value: string;
  onChange(text: string): void;
}) {
  const { colors } = useColorScheme();
  return (
    <View className="flex-1 gap-1">
      <Text variant="subhead" className="font-semibold">
        {label}
      </Text>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        keyboardType="number-pad"
        inputMode="numeric"
        placeholder="0"
        placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={label}
        className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
        style={{ fontVariant: ['tabular-nums'] }}
      />
    </View>
  );
}

function DateOption({
  testID,
  label,
  selected,
  onPress,
}: {
  testID: string;
  label: string;
  selected: boolean;
  onPress(): void;
}) {
  return (
    <Button
      variant={selected ? 'default' : 'secondary'}
      testID={testID}
      onPress={onPress}
      className="min-h-12 rounded-full"
      accessibilityState={{ selected }}
    >
      <Text>{label}</Text>
    </Button>
  );
}

export type TimeSpentSheetHandle = { present(): void };

/** T20 container: a medium sheet (large when the list is long) around `TimeSpentBody`. */
export function TimeSpentSheet({
  ref,
  ...body
}: Omit<TimeSpentBodyProps, 'onDone'> & { ref?: React.Ref<TimeSpentSheetHandle> }) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const [session, setSession] = React.useState(0);
  React.useImperativeHandle(ref, () => ({
    present: () => {
      setSession((s) => s + 1);
      sheet.current?.present();
    },
  }));
  return (
    <Sheet ref={sheet} accessibilityLabel={M.time.title} maxHeight={0.92}>
      <View style={{ flexShrink: 1, paddingBottom: insets.bottom + 8 }}>
        <TimeSpentBody key={session} {...body} onDone={() => sheet.current?.dismiss()} />
      </View>
    </Sheet>
  );
}
