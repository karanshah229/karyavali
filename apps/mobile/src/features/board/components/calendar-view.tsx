import * as Haptics from 'expo-haptics';
import { CalendarDays, ChevronLeft, ChevronRight, CircleAlert, Plus } from 'lucide-react-native';
import * as React from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { EmptyRow, EmptyState } from '@/components/empty-state';
import { GroupHeader } from '@/components/group-header';
import { GroupItem, groupPositionAt, RowGroup, type GroupPosition } from '@/components/row-group';
import { FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { localDayKey } from '@/data/dates';
import type { TaskDoc } from '@/data/types';
import { selectionKey } from '@/features/bulk/rows';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { TASK_ROW_TEXT_INSET } from '@/features/tasks/components/task-row';
import { repeatOf } from '@/features/tasks/domain/repeat';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { fmt, formatNumber } from '@/i18n';
import { deviceFirstWeekday } from '@/lib/device-calendar';
import { cardInputProps, startDrag } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';

import {
  addMonths,
  agendaOrder,
  agendaTime,
  agendaTitle,
  bucketByDay,
  dayLabel,
  dayStats,
  monthGrid,
  monthTitle,
  weekdayNames,
  weekOf,
  weekStartFrom,
  ymOf,
  type GridDay,
} from '../domain/calendar';
import { nextCalendarShrunk } from '../domain/calendar-collapse';
import { LS } from '../m3-strings';
import { BS } from '../strings';
import { STATUS_CLASS, STATUS_ICON } from './meta-icons';
import { TaskMeta } from './task-card';

import type { CardAction } from './board-view';
import type { CardInfo } from '../domain/card';

/** Month grid date number: grows with the font size up to 150 % (two digits fit a 1/7 column). */
export const DAY_NUMBER_MAX_FONT_SCALE = 1.5;

type RowProject = { name: string; color?: string | null; avatar?: string | null };

/**
 * My Tasks (KD-68): tasks of several projects, and maybe hundreds of them. Each row shows its
 * project and has its own rights, and only the rows near the screen are drawn. What is given for a
 * task stays the same object until it changes, so other rows are not drawn again.
 */
export type CalendarTaskLookup = {
  infoOf(task: TaskDoc): CardInfo;
  projectOf(task: TaskDoc): RowProject;
  /** Whether its row can be lifted and dropped on a day. */
  canMove(task: TaskDoc): boolean;
  /** Its row is drawn: the moment to find out what `canMove` needs. */
  onShown(task: TaskDoc): void;
};

const NO_INFOS: ReadonlyMap<string, CardInfo> = new Map();

type Props = {
  /** Top-level and subtasks that pass the filters (12A.11 "Which tasks"). */
  tasks: readonly TaskDoc[];
  /** Of one project's tasks, by task id. */
  infos?: ReadonlyMap<string, CardInfo>;
  /** Instead of `infos`, for tasks of several projects. */
  lookup?: CalendarTaskLookup;
  /** "Add task", and without `lookup` also dragging. */
  canEdit: boolean;
  /** Filters hide everything (J3 "No matching tasks"). */
  noResults: React.ReactNode | null;
  header?: React.ReactNode;
  nowMs: number;
  onAction(task: TaskDoc, action: CardAction): void;
  /** Drop on a day (a set time is kept). Never called for Linked or repeating tasks or Viewers. */
  onReschedule(task: TaskDoc, dayKey: string): void;
  /** "+ Add task" on an empty day (T2 with that due date). */
  onAddTask(dayKey: string): void;
  /** Selected day changes (the floating "+" uses it). */
  onSelectDay?(dayKey: string): void;
};

type Row = { task: TaskDoc; testID: string; position: GroupPosition };
/** What scrolls under the day's header; without a row it is the "No due date" header. */
type AgendaItem = { key: string; row: Row | null };

const rowsOf = (tasks: readonly TaskDoc[], testID: (taskId: string) => string): Row[] =>
  tasks.map((task, i) => ({
    task,
    testID: testID(task.id),
    position: groupPositionAt(i, tasks.length),
  }));

const EDGE = 28;
const MOVE_SLOP = 8;

/**
 * J15 Calendar view (ux-spec 12A.11): month grid with counts and overdue days, the agenda of the
 * selected day, "No due date · {n}", drag a row onto a day to reschedule (release without moving
 * opens the row menu with "Change due date", the non-drag path). Opens on today each time.
 */
export function CalendarView({
  tasks,
  infos = NO_INFOS,
  lookup,
  canEdit,
  noResults,
  header,
  nowMs,
  onAction,
  onReschedule,
  onAddTask,
  onSelectDay,
}: Props) {
  const { width, fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.3;
  const weekStart = React.useMemo(() => weekStartFrom(deviceFirstWeekday()), []);
  const todayKey = localDayKey(nowMs);
  const [selected, setSelected] = React.useState(todayKey);
  const [ym, setYm] = React.useState(() => ymOf(todayKey));
  const [shrunk, setShrunk] = React.useState(false);
  const [noDateOpen, setNoDateOpen] = React.useState(false);
  // `key`: a Linked task has the same id in every project, so the project is part of it.
  const [drag, setDrag] = React.useState<{ key: string; title: string } | null>(null);
  const [hoverKey, setHoverKey] = React.useState<string | null>(null);

  const { byDay, undated } = React.useMemo(() => bucketByDay(tasks), [tasks]);
  const stats = React.useMemo(() => dayStats(byDay, todayKey), [byDay, todayKey]);
  const weeks = React.useMemo(
    () => (largeText ? [weekOf(selected, weekStart)] : monthGrid(ym.year, ym.month, weekStart)),
    [largeText, selected, weekStart, ym],
  );
  const shownWeeks =
    shrunk && !drag && !largeText ? weeks.filter((w) => w.some((d) => d.key === selected)) : weeks;
  const agenda = React.useMemo(() => agendaOrder(byDay.get(selected) ?? []), [byDay, selected]);

  // Collapse to the selected week on scroll down; full month again at the top (F-5g / D6).
  const refreshControl = usePullToRefresh();
  const agendaRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const listRef = React.useRef<FlatList<AgendaItem>>(null);
  const scrollM = React.useRef({ offsetY: 0, contentH: 0, viewportH: 0, rowH: 0, dragging: false });
  const hiddenRows = largeText ? 0 : weeks.length - 1;
  const updateShrunk = (patch: Partial<typeof scrollM.current>) => {
    const m = Object.assign(scrollM.current, patch);
    setShrunk((prev) => nextCalendarShrunk(prev, { ...m, hiddenH: m.rowH * hiddenRows }));
  };
  const expand = () => {
    agendaRef.current?.scrollTo({ y: 0, animated: true });
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    scrollM.current.offsetY = 0;
    setShrunk(false);
  };
  const anyDue = byDay.size > 0;

  const select = (key: string) => {
    setSelected(key);
    onSelectDay?.(key);
    const next = ymOf(key);
    if (next.year !== ym.year || next.month !== ym.month) setYm(next);
  };
  React.useEffect(() => {
    onSelectDay?.(todayKey);
    // Opens on today each time (the selected day is not remembered).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const page = (delta: number) => {
    if (largeText) {
      const d = weekOf(selected, weekStart)[0]?.key ?? selected;
      const base = new Date(`${d}T12:00:00`);
      base.setDate(base.getDate() + delta * 7);
      select(localDayKey(base.getTime()));
      return;
    }
    const next = addMonths(ym, delta);
    setYm(next);
    AccessibilityInfo.announceForAccessibility(monthTitle(next.year, next.month));
  };

  // ---------- drag to reschedule ----------
  const gridRef = React.useRef<React.ComponentRef<typeof View>>(null);
  const rootRef = React.useRef<React.ComponentRef<typeof View>>(null);
  const gridBox = React.useRef({ x: 0, y: 0, w: 0, h: 0, rows: 1 });
  const rootBox = React.useRef({ x: 0, y: 0 });
  const ghostX = useSharedValue(0);
  const ghostY = useSharedValue(0);
  const edgeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const edgeDir = React.useRef(0);
  const weeksRef = React.useRef(shownWeeks);
  React.useEffect(() => {
    weeksRef.current = shownWeeks;
  }, [shownWeeks]);

  const measure = React.useCallback(() => {
    gridRef.current?.measureInWindow((x, y, w, h) => {
      gridBox.current = { x, y, w, h, rows: Math.max(1, weeksRef.current.length) };
    });
    rootRef.current?.measureInWindow((x, y) => {
      rootBox.current = { x, y };
    });
  }, []);

  const dayAt = React.useCallback((px: number, py: number): string | null => {
    const g = gridBox.current;
    if (px < g.x || px > g.x + g.w || py < g.y || py > g.y + g.h || g.w === 0) return null;
    const col = Math.min(6, Math.floor(((px - g.x) / g.w) * 7));
    const row = Math.min(g.rows - 1, Math.floor(((py - g.y) / g.h) * g.rows));
    return weeksRef.current[row]?.[col]?.key ?? null;
  }, []);

  const clearEdge = () => {
    if (edgeTimer.current) clearTimeout(edgeTimer.current);
    edgeTimer.current = null;
    edgeDir.current = 0;
  };

  const lift = React.useCallback(
    (key: string, title: string) => {
      measure();
      setDrag({ key, title });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [measure],
  );

  const hover = (px: number, py: number) => {
    setHoverKey(dayAt(px, py));
    // Holding near the grid's left or right edge for 400 ms pages the month.
    const g = gridBox.current;
    const inRows = py >= g.y && py <= g.y + g.h;
    const dir = inRows && px < g.x + EDGE ? -1 : inRows && px > g.x + g.w - EDGE ? 1 : 0;
    if (dir !== edgeDir.current) {
      clearEdge();
      edgeDir.current = dir;
      if (dir !== 0)
        edgeTimer.current = setTimeout(() => {
          setYm((v) => addMonths(v, dir));
          edgeDir.current = 0;
          setTimeout(measure, 50);
        }, 400);
    }
  };

  const tasksRef = React.useRef(tasks);
  const cb = React.useRef({ onAction, onReschedule });
  React.useEffect(() => {
    tasksRef.current = tasks;
    cb.current = { onAction, onReschedule };
  }, [tasks, onAction, onReschedule]);

  const taskOf = (key: string) => tasksRef.current.find((t) => selectionKey(t) === key);

  const drop = (key: string, px: number, py: number) => {
    clearEdge();
    setDrag(null);
    setHoverKey(null);
    const day = dayAt(px, py);
    const task = taskOf(key);
    if (!day || !task) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    cb.current.onReschedule(task, day);
    AccessibilityInfo.announceForAccessibility(
      fmt(LS.calendar.rescheduled, { date: agendaTitle(day) }),
    );
  };

  const openMenu = (key: string) => {
    clearEdge();
    setDrag(null);
    setHoverKey(null);
    const task = taskOf(key);
    if (task) cb.current.onAction(task, { kind: 'menu' });
  };

  const openTask = (key: string) => {
    const task = taskOf(key);
    if (task) cb.current.onAction(task, { kind: 'open' });
  };

  const cancel = () => {
    clearEdge();
    setDrag(null);
    setHoverKey(null);
  };

  const ghostStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: ghostX.get() }, { translateY: ghostY.get() }],
  }));

  const dragApi = React.useMemo(
    () => ({ ghostX, ghostY, rootBox, lift, hover, drop, openMenu, openTask, cancel }),
    // hover/drop/openMenu read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lift],
  );

  // ---------- grid ----------
  const swipe = Gesture.Pan()
    .activeOffsetX([-30, 30])
    .failOffsetY([-15, 15])
    .onEnd((e) => {
      if (Math.abs(e.translationX) > 60) scheduleOnRN(page, e.translationX < 0 ? 1 : -1);
    });

  const names = weekdayNames(weekStart, width < 360 ? 'narrow' : 'short');
  const monthText = largeText ? agendaTitle(selected) : monthTitle(ym.year, ym.month);
  const showToday = selected !== todayKey || !weeks.some((w) => w.some((d) => d.key === todayKey));

  const dayCell = (d: GridDay) => {
    const stat = stats.get(d.key);
    const isToday = d.key === todayKey;
    const isSel = d.key === selected;
    const hot = hoverKey === d.key;
    return (
      <Pressable
        key={d.key}
        testID={TestIds.calendar.day(d.key)}
        onPress={() => select(d.key)}
        role="button"
        accessibilityLabel={dayLabel(d.key, stat, isSel)}
        accessibilityState={{ selected: isSel }}
        className={cn(
          'min-h-12 flex-1 items-center justify-center gap-0.5 rounded-control py-1',
          isSel && 'border-[1.5px] border-primary',
          hot && 'bg-primary-tint',
        )}
      >
        {/* Grows with large text (a pill, not a fixed 28 dp circle) so "10"–"31" are never clipped;
            the date stops growing at 150 % so a week still fits seven columns. */}
        <View
          className={cn(
            'min-h-7 min-w-7 items-center justify-center rounded-full px-1',
            isToday && 'bg-primary',
          )}
        >
          <Text
            variant="subhead"
            numberOfLines={1}
            maxFontSizeMultiplier={DAY_NUMBER_MAX_FONT_SCALE}
            className={cn(
              isToday
                ? 'font-semibold text-primary-foreground'
                : d.inMonth
                  ? 'text-foreground'
                  : 'text-muted-foreground',
            )}
          >
            {d.day}
          </Text>
        </View>
        {stat && stat.count > 0 ? (
          <View className="flex-row items-center gap-0.5">
            {stat.overdue > 0 ? (
              <Icon as={CircleAlert} size="sm" className="text-destructive" />
            ) : null}
            <Text
              variant="caption"
              className={stat.overdue > 0 ? 'text-destructive' : 'text-muted-foreground'}
            >
              {stat.count}
            </Text>
          </View>
        ) : (
          <Text variant="caption"> </Text>
        )}
      </Pressable>
    );
  };

  // ---------- agenda ----------
  const dayHeader = (
    <GroupHeader
      testID={TestIds.calendar.agendaTitle}
      title={agendaTitle(selected)}
      count={agenda.length}
      first
    />
  );
  const emptyDay = !anyDue ? (
    // The view as a whole has nothing on it: the full empty state, with the Calendar
    // view's own icon (audit F22).
    <EmptyState
      testID={TestIds.calendar.empty}
      icon={CalendarDays}
      title={LS.calendar.emptyTitle}
      body={LS.calendar.emptyBody}
    />
  ) : agenda.length === 0 ? (
    // An empty day is one muted row in the day's group, "Add task" as its last row
    // (audit P14).
    <RowGroup>
      <GroupItem position={canEdit ? 'first' : 'only'} inset={0} inGroup>
        <EmptyRow testID={TestIds.calendar.nothingDue} text={LS.calendar.nothingDue} />
      </GroupItem>
      {canEdit ? (
        <GroupItem position="last" inset={TASK_ROW_TEXT_INSET} inGroup>
          <Pressable
            testID={TestIds.calendar.addTask}
            onPress={() => onAddTask(selected)}
            role="button"
            accessibilityLabel={LS.calendar.addTask.replace('+ ', '')}
            className="min-h-12 flex-row items-center pl-1 pr-gutter active:bg-accent"
            android_ripple={{ borderless: false }}
          >
            {/* In the 48 leading column of the agenda rows, like "Add task" in List view. */}
            <View className="size-12 items-center justify-center">
              <Icon as={Plus} size="md" scaleWithText className="text-primary" />
            </View>
            <Text className="flex-1 text-primary">{LS.calendar.addTask.replace('+ ', '')}</Text>
          </Pressable>
        </GroupItem>
      ) : null}
    </RowGroup>
  ) : null;
  const noDateHeader = (
    // The string carries its own " · {n}" (word order differs by language).
    <GroupHeader
      testID={TestIds.calendar.noDate}
      title={fmt(LS.calendar.noDate, { n: formatNumber(undated.length) })}
      expanded={noDateOpen}
      onToggle={() => setNoDateOpen((v) => !v)}
    />
  );
  const agendaRows = rowsOf(agenda, TestIds.calendar.row);
  const undatedRows = noDateOpen ? rowsOf(undated, TestIds.calendar.noDateRow) : [];
  const items: AgendaItem[] = [
    ...agendaRows.map((r) => ({ key: `${r.testID}:${r.task.projectId}`, row: r })),
    { key: 'no-date', row: null },
    ...undatedRows.map((r) => ({ key: `${r.testID}:${r.task.projectId}`, row: r })),
  ];
  const row = ({ task, testID, position }: Row, inGroup: boolean) => (
    <AgendaRow
      key={selectionKey(task)}
      testID={testID}
      position={position}
      inGroup={inGroup}
      task={task}
      info={lookup ? lookup.infoOf(task) : infos.get(task.id)}
      project={lookup?.projectOf(task)}
      draggable={
        (lookup ? lookup.canMove(task) : canEdit) &&
        task.kind !== 'mirror' &&
        !task.archived &&
        // KD-86: it has no due date.
        !repeatOf(task)
      }
      dimmed={drag?.key === selectionKey(task)}
      api={dragApi}
      onAction={onAction}
      onShown={lookup?.onShown}
    />
  );
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    updateShrunk({ offsetY: e.nativeEvent.contentOffset.y });
  const onRest = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    updateShrunk({ offsetY: e.nativeEvent.contentOffset.y, dragging: false });
  const scroller = {
    refreshControl,
    testID: TestIds.calendar.agenda,
    className: 'mt-2 flex-1 border-t border-border',
    contentContainerStyle: { paddingBottom: FAB_CLEARANCE },
    scrollEventThrottle: 32,
    onScroll,
    // Folds and unfolds once the finger is off (see `nextCalendarShrunk`). Browsers have no drag.
    onScrollBeginDrag: () => {
      if (Platform.OS !== 'web') scrollM.current.dragging = true;
    },
    onScrollEndDrag: onRest,
    // Android can drop the last `onScroll`: the month then stayed folded at the top.
    onMomentumScrollEnd: onRest,
    onContentSizeChange: (_: number, h: number) => updateShrunk({ contentH: h }),
    onLayout: (e: LayoutChangeEvent) => updateShrunk({ viewportH: e.nativeEvent.layout.height }),
    scrollEnabled: !drag,
  };

  return (
    <View
      ref={rootRef}
      testID={TestIds.calendar.view}
      className="flex-1"
      collapsable={false}
      onLayout={measure}
    >
      {header}
      <View className="flex-row items-center px-2">
        <Pressable
          testID={largeText ? TestIds.calendar.weekPrev : TestIds.calendar.prev}
          onPress={() => page(-1)}
          role="button"
          accessibilityLabel={largeText ? LS.calendar.prevWeek : LS.calendar.prevMonth}
          className="size-12 items-center justify-center"
        >
          <Icon as={ChevronLeft} size="lg" className="text-primary" />
        </Pressable>
        <Text
          testID={TestIds.calendar.monthTitle}
          variant="headline"
          role="heading"
          className="flex-1 text-center"
          accessibilityLiveRegion="polite"
          onPress={shrunk ? expand : undefined}
        >
          {monthText}
        </Text>
        <Pressable
          testID={largeText ? TestIds.calendar.weekNext : TestIds.calendar.next}
          onPress={() => page(1)}
          role="button"
          accessibilityLabel={largeText ? LS.calendar.nextWeek : LS.calendar.nextMonth}
          className="size-12 items-center justify-center"
        >
          <Icon as={ChevronRight} size="lg" className="text-primary" />
        </Pressable>
        {showToday ? (
          <Pressable
            testID={TestIds.calendar.today}
            onPress={() => select(todayKey)}
            role="button"
            accessibilityLabel={LS.calendar.today}
            className="min-h-12 justify-center px-2"
          >
            <Text className="text-primary">{LS.calendar.today}</Text>
          </Pressable>
        ) : null}
      </View>
      <View className="flex-row px-2" importantForAccessibility="no-hide-descendants">
        {names.map((n, i) => (
          <Text
            key={`${n}-${i}`}
            variant="caption"
            className="flex-1 text-center text-muted-foreground"
          >
            {n}
          </Text>
        ))}
      </View>
      <GestureDetector gesture={swipe}>
        <View
          ref={gridRef}
          collapsable={false}
          className="px-2"
          onLayout={(e) => {
            const rows = shownWeeks.length;
            if (rows > 0) scrollM.current.rowH = e.nativeEvent.layout.height / rows;
            // Lifting a task unfolds the month: the drop must find the days where they are now.
            measure();
          }}
          accessibilityActions={[
            { name: 'next', label: LS.calendar.nextMonth },
            { name: 'prev', label: LS.calendar.prevMonth },
          ]}
          onAccessibilityAction={(e: AccessibilityActionEvent) =>
            page(e.nativeEvent.actionName === 'next' ? 1 : -1)
          }
        >
          {shownWeeks.map((w) => (
            <View key={w[0]?.key} className="flex-row">
              {w.map(dayCell)}
            </View>
          ))}
        </View>
      </GestureDetector>

      {lookup ? (
        <FlatList
          ref={listRef}
          {...scroller}
          keyboardShouldPersistTaps="handled"
          data={noResults ? [] : items}
          keyExtractor={(item) => item.key}
          ListHeaderComponent={
            <>
              {noResults ?? dayHeader}
              {noResults ? null : emptyDay}
            </>
          }
          renderItem={({ item }) => (item.row ? row(item.row, false) : noDateHeader)}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
        />
      ) : (
        <ScrollView ref={agendaRef} {...scroller} keyboardShouldPersistTaps="handled">
          {noResults ?? (
            <>
              {dayHeader}
              {emptyDay ?? <RowGroup>{agendaRows.map((r) => row(r, true))}</RowGroup>}
              {noDateHeader}
              {undatedRows.length > 0 ? (
                <RowGroup>{undatedRows.map((r) => row(r, true))}</RowGroup>
              ) : null}
            </>
          )}
        </ScrollView>
      )}

      {drag ? (
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[
            {
              position: 'absolute',
              left: 0,
              top: 0,
              maxWidth: 260,
              elevation: 8,
              shadowColor: '#000',
              shadowOpacity: 0.18,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 8 },
            },
            ghostStyle,
          ]}
          className="rounded-control border border-input bg-card px-3 py-2"
        >
          <Text numberOfLines={1}>{drag.title}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

type DragApi = {
  ghostX: ReturnType<typeof useSharedValue<number>>;
  ghostY: ReturnType<typeof useSharedValue<number>>;
  rootBox: React.RefObject<{ x: number; y: number }>;
  lift(key: string, title: string): void;
  hover(px: number, py: number): void;
  drop(key: string, px: number, py: number): void;
  openMenu(key: string): void;
  openTask(key: string): void;
  cancel(): void;
};

/**
 * Agenda / undated row (9.2 look): long-press lifts it to drop on a day. Same frame as a task row
 * (`TaskRowFrame`): the 48 leading column holds the status at 24, growing with the text like the
 * completion circle (KD-13), so the title starts at `TASK_ROW_TEXT_INSET` at every text size.
 */
const AgendaRow = React.memo(function AgendaRow({
  testID,
  position,
  inGroup,
  task,
  info,
  project,
  draggable,
  dimmed,
  api,
  onAction,
  onShown,
}: {
  testID: string;
  /** Place in its inset rounded group (the day's tasks, or the undated ones). */
  position: GroupPosition;
  /** The group is drawn around the rows (not when only some rows are drawn). */
  inGroup: boolean;
  task: TaskDoc;
  info: CardInfo | undefined;
  /** My Tasks: first in the meta row. */
  project: RowProject | undefined;
  draggable: boolean;
  dimmed: boolean;
  api: DragApi;
  onAction(task: TaskDoc, action: CardAction): void;
  onShown: ((task: TaskDoc) => void) | undefined;
}) {
  React.useEffect(() => onShown?.(task), [onShown, task]);
  const id = selectionKey(task);
  const title = task.title;
  const time = agendaTime(task);
  const done = task.statusCategory === 'done';
  const offset = useSharedValue({ x: 0, y: 0 });

  const gesture = React.useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(draggable)
      .onStart((e) => {
        const root = api.rootBox.current ?? { x: 0, y: 0 };
        offset.set({ x: root.x, y: root.y });
        api.ghostX.set(e.absoluteX - root.x - 40);
        api.ghostY.set(e.absoluteY - root.y - 24);
        scheduleOnRN(api.lift, id, title);
      })
      .onUpdate((e) => {
        const o = offset.get();
        api.ghostX.set(e.absoluteX - o.x - 40);
        api.ghostY.set(e.absoluteY - o.y - 24);
        scheduleOnRN(api.hover, e.absoluteX, e.absoluteY);
      })
      .onEnd((e, success) => {
        const moved = Math.hypot(e.translationX, e.translationY) > MOVE_SLOP;
        if (!moved && success) scheduleOnRN(api.openMenu, id);
        else if (moved) scheduleOnRN(api.drop, id, e.absoluteX, e.absoluteY);
        else scheduleOnRN(api.cancel);
      });
    startDrag(pan, 300);
    // Viewers, Linked and repeating tasks: long-press opens the menu (no drag).
    const press = Gesture.LongPress()
      .enabled(!draggable)
      .minDuration(300)
      .onStart(() => {
        scheduleOnRN(api.openMenu, id);
      });
    const tap = Gesture.Tap()
      .maxDuration(280)
      .onEnd((_e, success) => {
        if (success) scheduleOnRN(api.openTask, id);
      });
    return Gesture.Race(pan, press, tap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draggable, id, title, api]);

  const actions = [
    { name: 'activate', label: BS.card.open },
    { name: 'menu', label: BS.card.moveTo },
    ...(draggable ? [{ name: 'due', label: LS.calendar.changeDue }] : []),
  ];

  return (
    <GroupItem position={position} inset={TASK_ROW_TEXT_INSET} inGroup={inGroup}>
      <GestureDetector gesture={gesture}>
        <View
          testID={testID}
          accessible
          role="button"
          accessibilityLabel={[info?.label ?? title, project?.name].filter(Boolean).join('. ')}
          accessibilityHint={BS.card.hint}
          accessibilityActions={actions}
          onAccessibilityAction={(e) => {
            const name = e.nativeEvent.actionName;
            if (name === 'activate') onAction(task, { kind: 'open' });
            else onAction(task, { kind: 'menu' });
          }}
          {...cardInputProps({
            onSelect: () => onAction(task, { kind: 'menu' }),
            onMenu: () => onAction(task, { kind: 'menu' }),
          })}
          style={{ opacity: dimmed ? 0.35 : 1 }}
          className="min-h-12 flex-row items-start pl-1"
        >
          <View className="size-12 items-center justify-center">
            <Icon
              as={STATUS_ICON[task.statusCategory]}
              size="lg"
              scaleWithText
              className={STATUS_CLASS[task.statusCategory]}
            />
          </View>
          <View className="flex-1 gap-1 py-3 pr-gutter">
            <View className="flex-row items-center gap-2">
              {time ? (
                <Text variant="footnote" className="font-semibold text-muted-foreground">
                  {time}
                </Text>
              ) : null}
              <Text className={cn('flex-1', done && 'text-muted-foreground')} numberOfLines={2}>
                {title}
              </Text>
            </View>
            {info ? (
              <TaskMeta info={info} leading={project ? <ProjectName {...project} /> : null} />
            ) : null}
          </View>
        </View>
      </GestureDetector>
    </GroupItem>
  );
});

function ProjectName({ name, color, avatar }: RowProject) {
  return (
    <View className="max-w-full flex-row items-center gap-1">
      <ProjectIcon name={name} color={color} avatar={avatar} size={16} />
      <Text variant="footnote" className="shrink text-muted-foreground">
        {name}
      </Text>
    </View>
  );
}
