import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  Folder,
  Maximize2,
  Sparkles,
  Tag as TagIcon,
  X,
} from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  firstColumnOf,
  personalProjectId,
  PRIORITIES,
  validateTaskTitle,
  type Priority,
} from '@karyavali/shared';

import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetTextInput, SheetView, type SheetRef } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  createTask,
  formatDueDate,
  orderAtEnd,
  startOfDay,
  useBoardTasks,
  useProjects,
  type ProjectDoc,
} from '@/data';
import { PriorityIcon, StatusIcon } from '@/features/board/components/meta-icons';
import { taskHref } from '@/features/board/navigation';
import { BS } from '@/features/board/strings';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { suggestDate } from '../domain/date-suggestion';
import { contextKey, useQuickAdd, type QuickAddDraft } from '../store';
import { QS } from '../strings';

type Panel = 'project' | 'status' | 'due' | 'priority' | 'tags' | null;

const EMPTY_DRAFT: QuickAddDraft = {
  title: '',
  notes: '',
  projectId: null,
  columnId: null,
  dueMs: null,
  priority: null,
  tagIds: [],
};

const DAY = 86_400_000;

function nextMonday(now: number): number {
  const d = new Date(startOfDay(now));
  const dow = d.getDay();
  d.setDate(d.getDate() + ((8 - dow) % 7 || 7));
  return d.getTime();
}

/**
 * T2 Quick add (ux-spec §11 T2, §14.4): a compact sheet on the keyboard. Title focused, Return
 * adds and keeps the sheet open (chips keep their values, "2 added"), Open details creates and
 * pushes task detail. Dismissing keeps the draft for the same context. Pickers open inline below
 * the chips, inside the sheet (never a second sheet).
 */
export function QuickAddHost() {
  const open = useQuickAdd((s) => s.open);
  const context = useQuickAdd((s) => s.context);
  const ref = React.useRef<SheetRef>(null);

  React.useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);

  return (
    <Sheet
      ref={ref}
      onDismiss={() => useQuickAdd.getState().close()}
      accessibilityLabel={QS.sheet}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="none"
    >
      <SheetView testID={TestIds.quickAdd.sheet}>
        {open ? <QuickAddForm key={contextKey(context)} /> : null}
      </SheetView>
    </Sheet>
  );
}

function QuickAddForm() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDark } = useColorScheme();
  const pid = useAuthStore((s) => s.pid);
  const context = useQuickAdd((s) => s.context);
  const added = useQuickAdd((s) => s.added);
  const key = contextKey(context);
  const saved = useQuickAdd.getState().drafts[key];
  const { data: projects } = useProjects();

  const [draft, setDraft] = React.useState<QuickAddDraft>(
    () =>
      saved ?? {
        ...EMPTY_DRAFT,
        projectId: context.projectId ?? null,
        columnId: context.columnId ?? null,
        dueMs: context.dueMs ?? null,
      },
  );
  const [panel, setPanel] = React.useState<Panel>(null);
  const [now] = React.useState(() => Date.now());

  // Keep the draft in the store so dismissing never loses it.
  React.useEffect(() => {
    useQuickAdd.getState().saveDraft(key, draft);
  }, [key, draft]);

  const fallbackId = pid ? personalProjectId(pid) : null;
  const project: ProjectDoc | undefined =
    projects.find((p) => p.id === (draft.projectId ?? fallbackId)) ??
    projects.find((p) => p.personal) ??
    projects[0];
  const column =
    project?.columns.find((c) => c.id === draft.columnId) ??
    (project ? (firstColumnOf(project.columns, 'open') ?? project.columns[0]) : undefined);
  const { data: boardTasks } = useBoardTasks(project?.id);

  const suggestion = suggestDate(draft.title, now);
  const titleOk = validateTaskTitle(draft.title) === null;
  const inProject = !!context.projectId;

  const update = (patch: Partial<QuickAddDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const add = (openDetails = false, titleOverride?: string) => {
    const title = titleOverride ?? draft.title;
    if (validateTaskTitle(title) !== null || !project || !column) return;
    const taskId = createTask({
      project,
      title,
      description: draft.notes.trim() || undefined,
      columnId: column.id,
      order: orderAtEnd(boardTasks.filter((t) => t.columnId === column.id)),
      priority: draft.priority,
      tagIds: draft.tagIds.filter((id) => id in project.tags),
      dueAt: draft.dueMs,
      dueHasTime: false,
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    AccessibilityInfo.announceForAccessibility(QS.added);
    useQuickAdd.getState().countAdded();
    update({ title: '', notes: '' });
    if (openDetails) {
      useQuickAdd.getState().close();
      router.push(taskHref(project.id, taskId));
    }
  };

  const pickDate = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: new Date(draft.dueMs ?? now),
        mode: 'date',
        onChange: (event, date) => {
          if (event.type === 'set' && date) update({ dueMs: startOfDay(date.getTime()) });
        },
      });
    }
  };

  const togglePanel = (next: Panel) => setPanel((p) => (p === next ? null : next));

  return (
    <View style={{ paddingBottom: Math.max(insets.bottom, 8) }} className="gap-2 px-4 pb-2">
      {added > 0 ? (
        <Text
          testID={TestIds.quickAdd.counter}
          variant="footnote"
          className="text-center text-muted-foreground"
          accessibilityLiveRegion="polite"
        >
          {fmt(QS.counter, { n: added })}
        </Text>
      ) : null}
      <SheetTextInput
        testID={TestIds.quickAdd.titleInput}
        autoFocus
        value={draft.title}
        onChangeText={(text) => {
          // Newlines are not allowed: Return (or a pasted newline) adds the task.
          if (/[\r\n]/.test(text)) {
            const cleaned = text.replace(/[\r\n]+/g, ' ').trim();
            update({ title: cleaned });
            add(false, cleaned);
            return;
          }
          update({ title: text });
        }}
        placeholder={QS.title}
        accessibilityLabel={QS.title}
        multiline
        maxLength={500}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => add()}
        placeholderTextColor={isDark ? '#A0A7B4' : '#5B6472'}
        style={{ maxHeight: 96 }}
        className="min-h-12 py-2 text-foreground ios:text-headline-ios android:text-headline-android"
      />
      <SheetTextInput
        testID={TestIds.quickAdd.notesInput}
        value={draft.notes}
        onChangeText={(notes) => update({ notes })}
        placeholder={QS.notes}
        accessibilityLabel={QS.notes}
        multiline
        maxLength={10000}
        placeholderTextColor={isDark ? '#A0A7B4' : '#5B6472'}
        style={{ maxHeight: 96 }}
        className="min-h-12 py-2 text-foreground ios:text-subhead-ios android:text-subhead-android"
      />
      {suggestion && draft.dueMs !== suggestion.dueMs ? (
        <Chip
          testID={TestIds.quickAdd.suggestion}
          icon={Sparkles}
          label={fmt(QS.suggestion, { label: suggestion.label })}
          onPress={() => update({ dueMs: suggestion.dueMs, title: suggestion.title })}
          className="self-start"
        />
      ) : null}
      <View className="flex-row items-center gap-2">
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 py-1.5 pr-2"
          className="flex-1"
        >
          {inProject ? (
            <Chip
              testID={TestIds.quickAdd.statusChip}
              icon={ChevronDown}
              label={column?.name ?? QS.status}
              accessibilityLabel={`${QS.status}: ${column?.name ?? ''}`}
              selected={panel === 'status'}
              onPress={() => togglePanel('status')}
            />
          ) : (
            <Chip
              testID={TestIds.quickAdd.projectChip}
              icon={Folder}
              label={project?.name ?? QS.project}
              accessibilityLabel={`${QS.project}: ${project?.name ?? ''}`}
              selected={panel === 'project'}
              onPress={() => togglePanel('project')}
            />
          )}
          <Chip
            testID={TestIds.quickAdd.dueChip}
            icon={CalendarDays}
            label={draft.dueMs != null ? formatDueDate(draft.dueMs, now) : QS.dueDate}
            accessibilityLabel={
              draft.dueMs != null ? `${QS.dueDate}: ${formatDueDate(draft.dueMs, now)}` : QS.dueDate
            }
            selected={panel === 'due'}
            onPress={() => togglePanel('due')}
            trailing={
              draft.dueMs != null ? (
                <Pressable
                  testID={TestIds.quickAdd.dueClear}
                  onPress={() => update({ dueMs: null })}
                  role="button"
                  accessibilityLabel={QS.clearDue}
                  hitSlop={8}
                  className="size-9 items-center justify-center"
                >
                  <Icon as={X} size={16} className="text-muted-foreground" />
                </Pressable>
              ) : null
            }
          />
          <Chip
            testID={TestIds.quickAdd.priorityChip}
            label={draft.priority ? BS.priority[draft.priority] : QS.priority}
            accessibilityLabel={`${QS.priority}: ${draft.priority ? BS.priority[draft.priority] : QS.none}`}
            selected={panel === 'priority'}
            onPress={() => togglePanel('priority')}
          />
          <Chip
            testID={TestIds.quickAdd.tagsChip}
            icon={TagIcon}
            label={
              draft.tagIds.length === 0
                ? QS.tags
                : draft.tagIds.length === 1
                  ? (project?.tags[draft.tagIds[0] ?? '']?.name ?? QS.tags)
                  : fmt(QS.tagsCount, { n: draft.tagIds.length })
            }
            selected={panel === 'tags'}
            onPress={() => togglePanel('tags')}
          />
        </ScrollView>
        <Pressable
          testID={TestIds.quickAdd.expand}
          onPress={() => add(true)}
          disabled={!titleOk}
          role="button"
          accessibilityLabel={QS.openDetails}
          accessibilityState={{ disabled: !titleOk }}
          className={cn(
            'size-12 items-center justify-center rounded-full',
            !titleOk && 'opacity-40',
          )}
        >
          <Icon as={Maximize2} size={20} className="text-muted-foreground" />
        </Pressable>
        <Pressable
          testID={TestIds.quickAdd.add}
          onPress={() => add()}
          disabled={!titleOk}
          role="button"
          accessibilityLabel={QS.addTask}
          accessibilityState={{ disabled: !titleOk }}
          className={cn(
            'size-12 items-center justify-center rounded-full bg-primary',
            !titleOk && 'opacity-40',
          )}
        >
          <Icon as={ArrowUp} size={22} className="text-primary-foreground" />
        </Pressable>
      </View>

      {panel === 'project' ? (
        <OptionList
          options={projects.map((p) => ({
            key: p.id,
            label: p.name,
            checked: p.id === project?.id,
            onPress: () => {
              update({ projectId: p.id, columnId: null, tagIds: [] });
              setPanel(null);
            },
          }))}
        />
      ) : null}
      {panel === 'status' && project ? (
        <OptionList
          options={project.columns.map((c) => ({
            key: c.id,
            label: c.name,
            leading: <StatusIcon category={c.category} />,
            checked: c.id === column?.id,
            onPress: () => {
              update({ columnId: c.id });
              setPanel(null);
            },
          }))}
        />
      ) : null}
      {panel === 'due' ? (
        <View className="gap-1">
          <OptionList
            options={[
              { key: 'today', label: QS.today, ms: startOfDay(now) },
              { key: 'tomorrow', label: QS.tomorrow, ms: startOfDay(now + DAY) },
              { key: 'next-week', label: QS.nextWeek, ms: nextMonday(now) },
              { key: 'none', label: QS.noDate, ms: null },
            ].map((o) => ({
              key: o.key,
              label: o.label,
              checked: draft.dueMs === o.ms,
              onPress: () => {
                update({ dueMs: o.ms });
                setPanel(null);
              },
            }))}
          />
          {Platform.OS === 'android' ? (
            <OptionList options={[{ key: 'pick', label: QS.pickDate, onPress: pickDate }]} />
          ) : (
            <DateTimePicker
              value={new Date(draft.dueMs ?? now)}
              mode="date"
              display="inline"
              onChange={(_e, date) => date && update({ dueMs: startOfDay(date.getTime()) })}
            />
          )}
        </View>
      ) : null}
      {panel === 'priority' ? (
        <OptionList
          options={[...[...PRIORITIES].reverse(), null].map((p: Priority | null) => ({
            key: p ?? 'none',
            label: p ? BS.priority[p] : QS.none,
            leading: p ? <PriorityIcon priority={p} /> : <View className="size-4" />,
            checked: draft.priority === p,
            onPress: () => {
              update({ priority: p });
              setPanel(null);
            },
          }))}
        />
      ) : null}
      {panel === 'tags' && project ? (
        Object.keys(project.tags).length === 0 ? (
          <Text variant="muted" className="py-2">
            {QS.noTags}
          </Text>
        ) : (
          <OptionList
            multi
            options={Object.entries(project.tags).map(([id, tag]) => ({
              key: id,
              label: tag.name,
              checked: draft.tagIds.includes(id),
              onPress: () =>
                update({
                  tagIds: draft.tagIds.includes(id)
                    ? draft.tagIds.filter((t) => t !== id)
                    : [...draft.tagIds, id],
                }),
            }))}
          />
        )
      ) : null}
    </View>
  );
}

type Option = {
  key: string;
  label: string;
  checked?: boolean;
  leading?: React.ReactNode;
  onPress(): void;
};

function OptionList({ options, multi }: { options: Option[]; multi?: boolean }) {
  return (
    <View className="overflow-hidden rounded-lg border border-border">
      {options.map((o) => (
        <Pressable
          key={o.key}
          testID={TestIds.quickAdd.option(o.key)}
          onPress={o.onPress}
          role={multi ? 'checkbox' : 'radio'}
          accessibilityLabel={o.label}
          accessibilityState={{ checked: !!o.checked }}
          className="min-h-12 flex-row items-center gap-3 px-3 active:bg-accent"
        >
          {o.leading}
          <Text className="flex-1">{o.label}</Text>
          {o.checked ? <Icon as={Check} size={18} className="text-primary" /> : null}
        </Pressable>
      ))}
    </View>
  );
}
