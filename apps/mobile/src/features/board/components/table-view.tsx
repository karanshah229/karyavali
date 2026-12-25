import * as Haptics from 'expo-haptics';
import {
  ArrowDown,
  ArrowUp,
  CalendarX,
  Layers,
  Plus,
  SlidersHorizontal,
} from 'lucide-react-native';
import * as React from 'react';
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { BoardFilters, TaskDoc } from '@/data';
import {
  BKS,
  selectionKey,
  SelectTick,
  tickedProps,
  useSelecting,
  useTicked,
} from '@/features/bulk/rows';
import { useLayout } from '@/hooks/use-layout';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { plural } from '@/i18n';
import { holdInputProps, withShift } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';

import {
  columnTitle,
  editableCell,
  fieldOfColumn,
  headerLabel,
  headerSortKey,
  headerSortState,
  tableCell,
  tableRowLabel,
  type CellContext,
  type TableColumn,
} from '../domain/table';
import { LS } from '../m3-strings';
import { BS } from '../strings';
import { STATUS_CLASS, STATUS_ICON } from './meta-icons';

const WIDTH: Record<string, number> = {
  status: 128,
  due: 112,
  priority: 104,
  assignees: 148,
  tags: 124,
  start: 112,
  time: 96,
  subtasks: 92,
  created: 88,
  updated: 88,
  id: 96,
};

/** M4 field columns are 120 wide. */
const widthOf = (c: TableColumn): number => WIDTH[c] ?? 120;

export type EditKind = 'status' | 'due' | 'priority' | 'assignees' | 'tags';

type Props = {
  tasks: readonly TaskDoc[];
  columns: readonly TableColumn[];
  filters: Pick<BoardFilters, 'sort' | 'direction'>;
  ctx: CellContext;
  /** Owner and Members (cell edits, "+ Add task"). */
  canEdit: boolean;
  /** Status and completion: editors, or the task's assignees. */
  canWork(task: TaskDoc): boolean;
  header?: React.ReactNode;
  onHeaderSort(column: TableColumn | 'task'): void;
  onColumns(): void;
  /** `range`: with Shift held (while selecting). */
  onOpen(task: TaskDoc, range?: boolean): void;
  /** KD-48: held with a finger (select) or right-clicked (menu). */
  onHold(task: TaskDoc, kind: 'select' | 'menu'): void;
  onComplete(task: TaskDoc): void;
  onEdit(task: TaskDoc, kind: EditKind): void;
  /** M4 field cells (Owners and Members): open the field's editor (12B.6). */
  onEditField?(task: TaskDoc, fieldId: string): void;
  onAddTask(): void;
};

/**
 * J14 Table view (ux-spec 12A.10): frozen "Task" column (circle + title), the other columns scroll
 * horizontally together with the header, header taps sort (the J4 sort), cells open their pickers
 * for editors. Each row is one screen-reader element with every visible column in its label.
 */
export function TableView({
  tasks,
  columns,
  filters,
  ctx,
  canEdit,
  canWork,
  header,
  onHeaderSort,
  onColumns,
  onOpen,
  onHold,
  onComplete,
  onEdit,
  onEditField,
  onAddTask,
}: Props) {
  const { selecting } = useSelecting();
  const { fontScale } = useWindowDimensions();
  const { contentWidth: width, wide } = useLayout();
  const largeText = fontScale >= 1.3;
  const frozenW = wide ? 360 : Math.max(160, Math.round(width * (largeText ? 0.6 : 0.45)));
  // + 1: each row's bottom border, so the cells inside keep a full 48 dp target (§17).
  const rowH = (largeText ? 72 : 48) + 1;
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.set(e.contentOffset.x);
  });
  const headerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -scrollX.get() }],
  }));
  const contentW = columns.reduce((sum, c) => sum + widthOf(c), 0);

  const sortIcon = (key: TableColumn | 'task') => {
    const state = headerSortState(filters, key, ctx.fieldDefs);
    return state ? (
      <Icon as={state === 'asc' ? ArrowUp : ArrowDown} size="sm" className="text-primary" />
    ) : null;
  };

  const headerCell = (key: TableColumn) => (
    <Pressable
      key={key}
      testID={TestIds.table.header(key)}
      onPress={() => onHeaderSort(key)}
      disabled={!headerSortKey(key, ctx.fieldDefs)}
      role={headerSortKey(key, ctx.fieldDefs) ? 'button' : undefined}
      accessibilityLabel={headerLabel(filters, key, ctx.fieldDefs)}
      style={{ width: widthOf(key), height: rowH }}
      className="flex-row items-center gap-1 px-2"
    >
      <Text variant="footnote" className="font-semibold text-muted-foreground" numberOfLines={2}>
        {columnTitle(key, ctx.fieldDefs)}
      </Text>
      {sortIcon(key)}
    </Pressable>
  );

  const refreshControl = usePullToRefresh();

  return (
    <View testID={TestIds.table.view} className="flex-1">
      <ScrollView
        refreshControl={refreshControl}
        stickyHeaderIndices={[1]}
        contentContainerStyle={{ paddingBottom: FAB_CLEARANCE }}
        keyboardShouldPersistTaps="handled"
      >
        <View>{header}</View>
        {/* Sticky header row */}
        <View className="flex-row border-b border-border bg-background">
          <View style={{ width: frozenW, height: rowH }} className="flex-row items-center pl-4">
            <Pressable
              testID={TestIds.table.header('task')}
              onPress={() => onHeaderSort('task')}
              role="button"
              accessibilityLabel={headerLabel(filters, 'task')}
              className="h-full flex-1 flex-row items-center gap-1"
            >
              <Text variant="footnote" className="font-semibold text-muted-foreground">
                {LS.table.task}
              </Text>
              {sortIcon('task')}
            </Pressable>
            <Pressable
              testID={TestIds.table.columnsButton}
              onPress={onColumns}
              role="button"
              accessibilityLabel={LS.table.columns}
              className="size-12 items-center justify-center"
            >
              <Icon as={SlidersHorizontal} size="md" className="text-primary" />
            </Pressable>
          </View>
          <View className="flex-1 overflow-hidden">
            <Animated.View style={[{ flexDirection: 'row', width: contentW }, headerStyle]}>
              {columns.map(headerCell)}
            </Animated.View>
            <Fade />
          </View>
        </View>

        <View className="flex-row">
          {/* Frozen column */}
          <View style={{ width: frozenW }}>
            {tasks.map((t) => (
              <FrozenCell
                key={t.id}
                task={t}
                height={rowH}
                largeText={largeText}
                label={tableRowLabel(t, columns, ctx)}
                canComplete={canWork(t) && t.kind !== 'mirror'}
                canEdit={canEdit}
                canChangeStatus={canWork(t)}
                onOpen={onOpen}
                onHold={onHold}
                onComplete={onComplete}
                onEdit={onEdit}
              />
            ))}
          </View>
          {/* Scrolling columns */}
          <View className="flex-1">
            <Animated.ScrollView
              keyboardShouldPersistTaps="handled"
              horizontal
              onScroll={onScroll}
              scrollEventThrottle={16}
              showsHorizontalScrollIndicator={false}
              directionalLockEnabled
            >
              <View style={{ width: contentW }}>
                {tasks.map((t) => (
                  <RowCells
                    key={t.id}
                    task={t}
                    columns={columns}
                    ctx={ctx}
                    height={rowH}
                    largeText={largeText}
                    canEdit={canEdit}
                    canChangeStatus={canWork(t)}
                    onOpen={onOpen}
                    onHold={onHold}
                    onEdit={onEdit}
                    onEditField={onEditField}
                  />
                ))}
              </View>
            </Animated.ScrollView>
            <Fade />
          </View>
        </View>

        <View className="flex-row items-center gap-3 px-4 py-3">
          <Text testID={TestIds.table.count} variant="footnote" className="text-muted-foreground">
            {plural(tasks.length, { one: LS.table.countOne, other: LS.table.count })}
          </Text>
          {canEdit ? (
            <Pressable
              testID={TestIds.table.addTask}
              onPress={onAddTask}
              disabled={selecting}
              role="button"
              accessibilityLabel={LS.table.addTask.replace('+ ', '')}
              accessibilityState={{ disabled: selecting }}
              className={cn(
                'min-h-12 flex-row items-center gap-1 px-2 active:bg-accent',
                selecting && 'opacity-40',
              )}
            >
              <Icon as={Plus} size="md" className="text-primary" />
              <Text className="text-primary">{LS.table.addTask.replace('+ ', '')}</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** Short fade at the trailing edge: there are more columns. */
function Fade() {
  return (
    <View
      pointerEvents="none"
      className="absolute bottom-0 right-0 top-0 w-3 bg-background opacity-60"
    />
  );
}

/** The scrolling cells of one row (hidden from screen readers: the frozen cell reads them all). */
function RowCells({
  task: t,
  columns,
  ctx,
  height,
  largeText,
  canEdit,
  canChangeStatus,
  onOpen,
  onHold,
  onEdit,
  onEditField,
}: {
  task: TaskDoc;
  height: number;
  largeText: boolean;
  canChangeStatus: boolean;
} & Pick<Props, 'columns' | 'ctx' | 'canEdit' | 'onOpen' | 'onHold' | 'onEdit' | 'onEditField'>) {
  const ticked = useTicked(selectionKey(t));
  return (
    <View
      style={{ height }}
      className={cn('flex-row border-b border-border', ticked && 'bg-primary-tint')}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {columns.map((c) => {
        const cell = tableCell(t, c, ctx);
        const kind = editableCell(t, c);
        const fieldId = fieldOfColumn(c);
        const fieldEditable =
          !!fieldId && !!onEditField && canEdit && !t.archived && t.kind !== 'mirror';
        const editable = !!kind && (kind === 'status' ? canChangeStatus : canEdit) && !t.archived;
        return (
          <Pressable
            key={c}
            testID={TestIds.table.cell(t.id, c)}
            role="button"
            accessibilityLabel={`${columnTitle(c, ctx.fieldDefs)}: ${cell.text}`}
            // While selecting, a cell ticks its row and never opens a picker.
            onPress={(e) =>
              ticked !== null
                ? onOpen(t, withShift(e))
                : fieldEditable && fieldId
                  ? onEditField?.(t, fieldId)
                  : editable && kind
                    ? onEdit(t, kind)
                    : onOpen(t)
            }
            {...holdInputProps({
              onSelect: () => onHold(t, 'select'),
              onMenu: () => onHold(t, 'menu'),
            })}
            style={{ width: widthOf(c) }}
            className="flex-row items-center gap-1 px-2 active:bg-accent"
          >
            {c === 'status' ? (
              <Icon
                as={STATUS_ICON[t.statusCategory]}
                size="sm"
                className={STATUS_CLASS[t.statusCategory]}
              />
            ) : null}
            {c === 'due' && cell.tone === 'destructive' ? (
              <Icon as={CalendarX} size="sm" className="text-destructive" />
            ) : null}
            <Text
              variant="footnote"
              numberOfLines={largeText ? 2 : 1}
              className={cn(
                'shrink',
                cell.tone === 'destructive' && 'text-destructive',
                cell.tone === 'muted' && 'text-muted-foreground',
              )}
            >
              {cell.text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function FrozenCell({
  task,
  height,
  largeText,
  label,
  canComplete,
  canEdit,
  canChangeStatus,
  onOpen,
  onHold,
  onComplete,
  onEdit,
}: {
  task: TaskDoc;
  height: number;
  largeText: boolean;
  label: string;
  canComplete: boolean;
  canEdit: boolean;
  canChangeStatus: boolean;
  onOpen(task: TaskDoc, range?: boolean): void;
  onHold(task: TaskDoc, kind: 'select' | 'menu'): void;
  onComplete(task: TaskDoc): void;
  onEdit(task: TaskDoc, kind: EditKind): void;
}) {
  const ticked = useTicked(selectionKey(task));
  const linked = task.kind === 'mirror';
  const done = task.statusCategory === 'done';
  const live = !task.archived;
  // Row actions (12A.10); Linked tasks: no Complete, no due date (12A.6).
  const actions =
    ticked !== null
      ? [{ name: 'activate', label: BKS.select }]
      : [
          { name: 'activate', label: LS.table.actions.open },
          { name: 'select', label: BKS.select },
          ...(canComplete && live
            ? [
                {
                  name: 'complete',
                  label: done ? LS.table.actions.reopen : LS.table.actions.complete,
                },
              ]
            : []),
          ...(canChangeStatus && live ? [{ name: 'status', label: LS.table.actions.status }] : []),
          ...(canEdit && live && !linked
            ? [
                { name: 'due', label: LS.table.actions.due },
                { name: 'priority', label: LS.table.actions.priority },
                { name: 'assignees', label: LS.table.actions.assignees },
              ]
            : []),
        ];
  const onAction = (e: AccessibilityActionEvent) => {
    const name = e.nativeEvent.actionName;
    if (name === 'complete') onComplete(task);
    else if (name === 'status' || name === 'due' || name === 'priority' || name === 'assignees')
      onEdit(task, name);
    else if (name === 'select') onHold(task, 'select');
    else onOpen(task);
  };
  return (
    <View
      testID={TestIds.table.row(task.id)}
      style={{ height }}
      className={cn(
        'flex-row items-center border-b border-border pl-2',
        linked && task.linkState === 'frozen' && 'opacity-60',
        ticked && 'bg-primary-tint',
      )}
    >
      {ticked !== null ? (
        <Pressable
          onPress={(e) => onOpen(task, withShift(e))}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          role="button"
          accessibilityLabel={label}
        >
          <SelectTick column ticked={ticked} testID={TestIds.bulk.tick(task.id)} />
        </Pressable>
      ) : linked ? (
        <View
          className="size-12 items-center justify-center"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <View className="size-6 items-center justify-center rounded-badge bg-muted">
            <Icon as={Layers} size="sm" className="text-muted-foreground" />
          </View>
        </View>
      ) : (
        <Pressable
          testID={TestIds.table.circle(task.id)}
          role="button"
          // Labelled and 48 dp (the a11y audit found an unlabelled 44 dp control here).
          accessibilityLabel={`${done ? LS.table.actions.reopen : LS.table.actions.complete}, ${task.title}`}
          accessibilityState={{ disabled: !canComplete || !live }}
          disabled={!canComplete || !live}
          onPress={() => {
            if (!done) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            onComplete(task);
          }}
          className="size-12 items-center justify-center"
        >
          <Icon
            as={STATUS_ICON[task.statusCategory]}
            size="lg"
            className={STATUS_CLASS[task.statusCategory]}
          />
        </Pressable>
      )}
      <Pressable
        onPress={(e) => onOpen(task, withShift(e))}
        {...holdInputProps({
          onSelect: () => onHold(task, 'select'),
          onMenu: () => onHold(task, 'menu'),
        })}
        {...tickedProps(ticked)}
        accessibilityLabel={label}
        accessibilityHint={ticked === null ? BS.card.hint : BKS.rowHint}
        accessibilityActions={actions}
        onAccessibilityAction={onAction}
        className="h-full flex-1 justify-center pr-2 active:bg-accent"
      >
        <Text
          numberOfLines={largeText ? 2 : 1}
          className={cn(done && !linked && 'text-muted-foreground')}
        >
          {task.title}
        </Text>
      </Pressable>
    </View>
  );
}
