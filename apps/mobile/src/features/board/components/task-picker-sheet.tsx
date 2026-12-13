import * as Haptics from 'expo-haptics';
import { Circle, CircleCheck, Search, X } from 'lucide-react-native';
import * as React from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import {
  addLinkedTask,
  linkedTaskId,
  projectCardAsProject,
  removeLinkedTask,
  taskDueMs,
  useMyOpenTasks,
  useProjectCards,
  useSearchCorpus,
  type ProjectDoc,
  type TaskDoc,
} from '@/data';
import { useRecentTasks } from '@/features/tasks/stores/recent-tasks';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, plural } from '@/i18n';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

import { taskPickerModel, type TaskPickerRow } from '../domain/m3-flows';
import { LS } from '../m3-strings';
import { useLinkedWarning } from './linked-warning';
import { STATUS_CLASS, STATUS_ICON } from './meta-icons';

const HOST = 'task-picker';

/**
 * T17 "Add a task from another project…" (ux-spec 12A.5): search the tasks you can see in other
 * projects (on-device), tick to add a Linked task here at once (T18 first when it applies), tap
 * again to remove it during this visit.
 */
export function TaskPickerSheet({
  open,
  project,
  holderTasks,
  onClose,
}: {
  open: boolean;
  /** The project the Linked tasks go into. */
  project: ProjectDoc;
  /** Its live tasks (to find the Linked tasks already here). */
  holderTasks: readonly TaskDoc[];
  onClose(): void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useColorScheme();
  const pid = useAuthStore((s) => s.pid);
  const corpus = useSearchCorpus();
  const mine = useMyOpenTasks().data;
  const cards = useProjectCards().data;
  const recent = useRecentTasks((s) => s.recent);
  const warning = useLinkedWarning(HOST);
  const [query, setQuery] = React.useState('');
  const [added, setAdded] = React.useState<ReadonlySet<string>>(new Set());
  const [now] = React.useState(() => Date.now());

  const [openedAt, setOpenedAt] = React.useState(open);
  if (open !== openedAt) {
    setOpenedAt(open);
    if (open) {
      setQuery('');
      setAdded(new Set());
    }
  }

  const projects = React.useMemo(() => {
    const map = new Map<string, ProjectDoc>();
    for (const c of cards) map.set(c.id, projectCardAsProject(c));
    for (const p of corpus.projects) map.set(p.id, p);
    return map;
  }, [cards, corpus.projects]);

  const tasks = React.useMemo(() => {
    const map = new Map<string, TaskDoc>();
    for (const t of [...corpus.tasks, ...mine]) map.set(`${t.projectId}/${t.id}`, t);
    return [...map.values()];
  }, [corpus.tasks, mine]);

  const linkedHere = React.useMemo(
    () =>
      new Set(
        holderTasks
          .filter((t) => t.kind === 'mirror' && t.source && !t.deletedAt)
          .map((t) => `${t.source!.projectId}/${t.source!.taskId}`),
      ),
    [holderTasks],
  );

  const model = taskPickerModel({
    tasks,
    projects,
    holderProjectId: project.id,
    linkedHere,
    me: pid,
    recent,
    query,
    dueMs: taskDueMs,
    nowMs: now,
  });

  // Result count after typing settles ("4 tasks").
  const count = model.results.length;
  React.useEffect(() => {
    if (!model.searching) return;
    const t = setTimeout(
      () =>
        AccessibilityInfo.announceForAccessibility(
          plural(count, { one: LS.taskPicker.countOne, other: LS.taskPicker.count }),
        ),
      600,
    );
    return () => clearTimeout(t);
  }, [count, model.searching]);

  const keyOfOriginal = (o: TaskDoc) => `${o.projectId}/${o.id}`;

  const toggle = (r: TaskPickerRow) => {
    const original = r.original;
    if (!original) return;
    const key = keyOfOriginal(original);
    if (added.has(key)) {
      removeLinkedTask(project.id, linkedTaskId(original));
      setAdded((s) => new Set([...s].filter((k) => k !== key)));
      AccessibilityInfo.announceForAccessibility(
        fmt(LS.picker.removedFrom, { project: project.name }),
      );
      return;
    }
    if (r.state !== 'eligible') return;
    const originalProject = projects.get(original.projectId);
    if (!originalProject) return;
    warning.confirm(project, () => {
      void addLinkedTask({ holder: project, original, originalProject });
      setAdded((s) => new Set([...s, key]));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      AccessibilityInfo.announceForAccessibility(fmt(LS.picker.addedTo, { project: project.name }));
    });
  };

  const rowView = (r: TaskPickerRow) => {
    const isAdded = !!r.original && added.has(keyOfOriginal(r.original));
    const dimmed = !isAdded && r.state !== 'eligible';
    const reason =
      r.state === 'already'
        ? LS.taskPicker.alreadyHere
        : r.state === 'cant_see'
          ? LS.taskPicker.cantSee
          : null;
    const status =
      r.task.kind === 'mirror'
        ? (r.task.snapshot?.statusLabel ?? '')
        : (projects.get(r.task.projectId)?.columns.find((c) => c.id === r.task.columnId)?.name ??
          '');
    return (
      <Pressable
        key={`${r.task.projectId}/${r.task.id}`}
        testID={TestIds.taskPicker.row(r.task.id)}
        onPress={() => toggle(r)}
        disabled={dimmed}
        role="checkbox"
        accessibilityState={{ checked: isAdded || r.state === 'already', disabled: dimmed }}
        accessibilityLabel={fmt(LS.taskPicker.rowLabel, {
          title: r.task.title,
          project: r.projectName,
          status: reason ?? status,
          state: isAdded ? LS.taskPicker.selected : LS.taskPicker.notSelected,
        })}
        className={cn(
          'min-h-14 flex-row items-center gap-3 px-4 py-2 active:bg-accent',
          dimmed && 'opacity-50',
        )}
      >
        <Icon
          as={STATUS_ICON[r.task.statusCategory]}
          size={20}
          className={STATUS_CLASS[r.task.statusCategory]}
        />
        <View className="flex-1">
          <Text numberOfLines={2}>{r.task.title}</Text>
          <View className="flex-row items-center gap-2">
            <View className="rounded-full bg-muted px-2 py-0.5">
              <Text variant="caption" className="text-muted-foreground" numberOfLines={1}>
                {r.projectName}
              </Text>
            </View>
            {isAdded ? (
              <Text
                testID={TestIds.taskPicker.added(r.task.id)}
                variant="footnote"
                className="text-primary"
              >
                {LS.picker.added}
              </Text>
            ) : reason ? (
              <Text variant="footnote" className="text-muted-foreground">
                {reason}
              </Text>
            ) : null}
          </View>
        </View>
        <Icon
          as={isAdded || r.state === 'already' ? CircleCheck : Circle}
          size={24}
          className={isAdded ? 'text-primary' : 'text-muted-foreground'}
        />
      </Pressable>
    );
  };

  const section = (key: 'assigned' | 'recent' | 'results', title: string, rows: TaskPickerRow[]) =>
    rows.length > 0 ? (
      <View key={key} testID={TestIds.taskPicker.section(key)}>
        <Text variant="section" role="heading" className="px-4 pb-1 pt-3">
          {title}
        </Text>
        {rows.map(rowView)}
      </View>
    ) : null;

  const empty = model.searching
    ? model.results.length === 0
      ? fmt(LS.taskPicker.noResults, { q: query.trim() })
      : null
    : model.assigned.length + model.recent.length === 0
      ? LS.taskPicker.nothing
      : null;
  const ios = Platform.OS === 'ios';
  const others = project.memberIds.length >= 2 && !project.personal;

  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={LS.taskPicker.title}
      testID={TestIds.taskPicker.sheet}
      portalHost={HOST}
      snapPoints={['92%']}
    >
      <View style={{ flexShrink: 1, paddingBottom: insets.bottom + 8 }}>
        <View className="min-h-12 flex-row items-center px-2">
          <View className="min-w-16 items-start">
            {!ios ? (
              <Pressable
                testID={TestIds.taskPicker.cancel}
                onPress={onClose}
                role="button"
                accessibilityLabel={LS.taskPicker.close}
                className="min-h-12 justify-center px-2"
              >
                <Icon as={X} size={22} className="text-foreground" />
              </Pressable>
            ) : null}
          </View>
          <Text variant="headline" role="heading" className="flex-1 text-center">
            {LS.taskPicker.title}
          </Text>
          <Pressable
            testID={TestIds.taskPicker.done}
            onPress={onClose}
            role="button"
            accessibilityLabel={LS.taskPicker.done}
            className="min-h-12 min-w-16 items-end justify-center px-2"
          >
            <Text className="font-semibold text-primary">{LS.taskPicker.done}</Text>
          </Pressable>
        </View>
        <Text variant="footnote" className="px-4 pb-2 text-muted-foreground">
          {LS.taskPicker.help}
        </Text>
        <View className="mx-4 mb-1 min-h-12 flex-row items-center gap-2 rounded-md border border-input bg-background px-3">
          <Icon as={Search} size={18} className="text-muted-foreground" />
          <TextInput
            testID={TestIds.taskPicker.search}
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={LS.taskPicker.search}
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel={LS.taskPicker.search}
            returnKeyType="search"
            className="min-h-12 flex-1 text-foreground ios:text-body-ios android:text-body-android"
          />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
          {section('assigned', LS.taskPicker.assigned, model.assigned)}
          {section('recent', LS.taskPicker.recent, model.recent)}
          {section('results', LS.taskPicker.results, model.results)}
          {empty ? (
            <Text
              testID={TestIds.taskPicker.empty}
              variant="muted"
              className="px-4 py-6 text-center"
            >
              {empty}
            </Text>
          ) : null}
          {others ? (
            <Text variant="footnote" className="px-4 pb-2 pt-3 text-muted-foreground">
              {fmt(LS.taskPicker.footnote, { project: project.name })}
            </Text>
          ) : null}
        </ScrollView>
      </View>
      {warning.element}
    </ControlledSheet>
  );
}
