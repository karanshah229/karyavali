import * as Haptics from 'expo-haptics';
import { Clock, X } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TIME_LOG_LIMITS } from '@karyavali/shared';

import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet, type SheetRef } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { TimeLogDoc } from '@/data/time-logs';
import { AUTOSAVE_MS } from '@/hooks/use-autosave-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { systemAlert } from '@/lib/alert';
import { useSubmitKeys } from '@/lib/submit-keys';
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
  workDayKeys,
  type DurationFields,
} from '../domain/time-spent';
import { m3Strings as M } from '../m3-strings';

const EMPTY_FIELDS: DurationFields = { days: '', hours: '', minutes: '' };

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
 * T20 body (ux-spec 12A.13): log form (days, hours, minutes; up to 7 days; no date field: a new
 * entry is for today, an edited one keeps its date), total and per-person lines (2+ people), and
 * the entries list, newest work date first. Own entries: long-press (or the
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
  const { colors } = useColorScheme();
  const nowMs = now();
  const today = workDayKeys(nowMs).today;
  const [fields, setFields] = React.useState<DurationFields>(EMPTY_FIELDS);
  /** Set only while editing: the entry keeps its own work date. */
  const [editDate, setEditDate] = React.useState<string | null>(null);
  const [note, setNote] = React.useState('');
  const [editing, setEditing] = React.useState<string | null>(null);
  const [actionsFor, setActionsFor] = React.useState<string | null>(null);
  const [fresh, setFresh] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 1500);
    return () => clearTimeout(t);
  }, [fresh]);

  const total = fieldsMinutes(fields);
  const setField = (key: keyof DurationFields, max: number, digits: number) => (t: string) => {
    const d = digitsOnly(t, digits);
    setFields((f) => ({ ...f, [key]: d && Number(d) > max ? String(max) : d }));
  };
  const check = checkDuration(total);
  const sorted = entries ? sortEntries(entries) : [];
  const summary = timeSummary({ entries, task });
  const nameOf = (id: string) => (id === viewerId ? M.time.you : person(id).name || M.time.someone);

  const clear = () => {
    setFields(EMPTY_FIELDS);
    setNote('');
    setEditDate(null);
    setEditing(null);
  };

  // D14: editing my entry saves by itself (after a pause, on Done and when the sheet closes).
  const editEntry = editing ? (entries?.find((e) => e.id === editing) ?? null) : null;
  const cleanNote = note.trim() ? note.trim() : null;
  const editChanged =
    !!editEntry &&
    check === 'ok' &&
    (total !== editEntry.minutes || cleanNote !== (editEntry.note ?? null));
  const pendingEdit = React.useRef<(() => void) | null>(null);
  React.useLayoutEffect(() => {
    pendingEdit.current =
      editing && editChanged
        ? () => onEdit(editing, { minutes: total, workDate: editDate || today, note: cleanNote })
        : null;
  });
  const flushEdit = React.useCallback(() => {
    const run = pendingEdit.current;
    pendingEdit.current = null;
    run?.();
  }, []);
  React.useEffect(() => {
    if (!editChanged) return;
    const t = setTimeout(flushEdit, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [editChanged, total, cleanNote, flushEdit]);
  React.useEffect(() => flushEdit, [flushEdit]);
  const finishEdit = () => {
    flushEdit();
    clear();
  };

  const submit = () => {
    if (check !== 'ok') return;
    const input = {
      minutes: total,
      workDate: (editing && editDate) || today,
      note: note.trim() ? note.trim() : null,
    };
    if (editing) {
      finishEdit();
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
  // Desktop web (KD-3): Enter or Ctrl/Cmd+Enter in the note logs the time (or ends the edit).
  const noteKeys = useSubmitKeys({ onSubmit: submit });

  const startEdit = (entry: TimeLogDoc) => {
    setFields(fieldsFor(entry.minutes));
    setEditDate(entry.workDate);
    setNote(entry.note ?? '');
    setEditing(entry.id);
    setActionsFor(null);
  };

  const confirmDelete = (entry: TimeLogDoc) => {
    setActionsFor(null);
    // Native alert: it shows above this sheet's modal on both platforms.
    systemAlert(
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

  const showTotal = summary.total > 0 || sorted.length > 0;

  return (
    <View testID={TestIds.timeSpent.sheet} className="flex-shrink">
      <View className="min-h-12 flex-row items-center justify-between px-4">
        <Text variant="title3" role="heading">
          {M.time.title}
        </Text>
        <Button
          variant="ghost"
          testID={TestIds.timeSpent.done}
          onPress={() => {
            flushEdit();
            onDone();
          }}
        >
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
                  onPress={finishEdit}
                  className="h-12 w-12 items-center justify-center"
                  role="button"
                  accessibilityLabel={M.time.cancelEditing}
                >
                  <Icon as={X} size={20} className="text-muted-foreground" />
                </Pressable>
              </View>
            ) : null}
            <View className="flex-row gap-3">
              <NumberField
                testID={TestIds.timeSpent.daysInput}
                label={M.time.days}
                value={fields.days}
                onChange={setField('days', 99, 2)}
                onSubmit={submit}
              />
              <NumberField
                testID={TestIds.timeSpent.hoursInput}
                label={M.time.hours}
                value={fields.hours}
                onChange={setField('hours', 23, 2)}
                onSubmit={submit}
              />
              <NumberField
                testID={TestIds.timeSpent.minutesInput}
                label={M.time.minutes}
                value={fields.minutes}
                onChange={setField('minutes', 59, 2)}
                onSubmit={submit}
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
            <TextInput
              testID={TestIds.timeSpent.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder={M.time.notePlaceholder}
              placeholderTextColor={colors.mutedForeground}
              accessibilityLabel={M.time.note}
              {...noteKeys}
              maxLength={TIME_LOG_LIMITS.note}
              className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
            />
            <Button
              testID={TestIds.timeSpent.log}
              onPress={submit}
              disabled={check !== 'ok'}
              accessibilityState={{ disabled: check !== 'ok' }}
            >
              <Text>{editing ? M.time.doneEditing : M.time.log}</Text>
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
  onSubmit,
}: {
  testID: string;
  label: string;
  value: string;
  onChange(text: string): void;
  /** Desktop web (KD-3): Enter or Ctrl/Cmd+Enter logs the time. */
  onSubmit(): void;
}) {
  const { colors } = useColorScheme();
  const keys = useSubmitKeys({ onSubmit });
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
        {...keys}
        placeholder="0"
        placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={label}
        className="min-h-12 rounded-md border border-input bg-card px-3 py-2 text-foreground ios:text-body-ios android:text-body-android"
        style={{ fontVariant: ['tabular-nums'] }}
      />
    </View>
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
