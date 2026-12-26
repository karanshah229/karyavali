import * as Haptics from 'expo-haptics';
import { Ellipsis, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View, type AccessibilityActionEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  measure,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Column } from '@karyavali/shared';

import { GroupHeader } from '@/components/group-header';
import { PersonAvatar } from '@/components/person-avatar';
import { Button } from '@/components/ui/button';
import { FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { BoardColumn, TaskDoc } from '@/data';
import { BKS, selectionKey, tickedProps, useSelecting, useTicked } from '@/features/bulk/rows';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useGrowingCount } from '@/hooks/use-growing-count';
import { useLayout } from '@/hooks/use-layout';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { fmt, formatNumber, plural } from '@/i18n';
import { useInProgress } from '@/lib/in-progress';
import { cardInputProps, isTouchInput, startDrag } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';

import { LS } from '../m3-strings';
import { BS } from '../strings';
import { PriorityIcon } from './meta-icons';
import { StatusStrip } from './status-strip';
import { TaskCardBody } from './task-card';

import type { CardInfo } from '../domain/card';
import type { Lane } from '../domain/swimlanes';

/** M3 J16: lanes inside each column (ux-spec 12A.12). */
export type SwimlaneProps = {
  lanes: readonly Lane[];
  /** columnId → laneKey → tasks. */
  cells: ReadonlyMap<string, ReadonlyMap<string, readonly TaskDoc[]>>;
  collapsed: ReadonlySet<string>;
  onToggle(laneKey: string): void;
  onCollapseAll(): void;
  onExpandAll(): void;
  /** Long-press on a lane header: "Collapse all lanes" / "Expand all lanes" menu. */
  onLaneMenu(): void;
};

/** Card actions available from the card itself (menu, screen-reader custom actions). */
export type CardAction =
  /** `range`: with Shift held (while selecting: tick the rows in between). */
  | { kind: 'open'; range?: boolean }
  | { kind: 'menu' }
  /** KD-48: start selecting with this task ticked. */
  | { kind: 'select' }
  | { kind: 'move'; columnId: string }
  | { kind: 'complete' }
  | { kind: 'up' }
  | { kind: 'down' }
  /** M3 Linked task: open the original's T3. */
  | { kind: 'original' };

type BoardViewProps = {
  groups: readonly BoardColumn[];
  infos: ReadonlyMap<string, CardInfo>;
  canEdit: boolean;
  /** Manual sort: reordering inside a column is allowed. */
  manual: boolean;
  /** No tasks at all in the project (first column shows "Add your first task"). */
  emptyProject: boolean;
  initialPage?: number;
  onPageChange?(index: number): void;
  onAction(task: TaskDoc, action: CardAction): void;
  /** Drop at `index` of the target column's visible list (without the moving task). */
  onDrop(task: TaskDoc, columnId: string, index: number): void;
  onAddTask(columnId: string): void;
  onColumnMenu(column: Column): void;
  /**
   * Status editing (column menus on non-Done columns). Owner only in
   * shared projects (ux-spec 12.15); defaults to canEdit.
   */
  canEditStatuses?: boolean;
  /** M3 Swimlanes view: lanes inside each column; drag changes the status only. */
  swimlanes?: SwimlaneProps;
};

const GUTTER = 16;
const GAP = 8;
const PEEK = 32;
const WIDE_COLUMN = 320;
const EDGE = 24;
const V_EDGE = 48;
const MOVE_SLOP = 8;

/** Drag diagnostics, kept in release builds (logcat: "[karyavali] drag"). */
function logDrag(message: string) {
  console.log(`[karyavali] drag ${message}`);
}
/** The end of a column scrolls clear of the floating "+" (it sits over the columns' bottom). */
const COLUMN_CONTENT = {
  gap: 8,
  paddingHorizontal: 8,
  paddingBottom: FAB_CLEARANCE,
  paddingTop: 4,
};

type CardLayout = { y: number; h: number };
type ColumnLayout = { top: number; height: number };

/**
 * Board view (ux-spec J3, F3, §14): one column per screen width with a peek of the next, a
 * status strip to jump between columns, and long-press drag of cards between and within columns.
 *
 * Drag runs on the UI thread (gesture-handler + Reanimated): the finger position, the floating
 * card and the drop indicator never touch React state per frame. React state changes only at
 * lift, when the target column changes (strip highlight, haptic), at the screen edges (auto page /
 * auto scroll) and at drop. Releasing a lifted card without moving starts selecting instead (KD-48;
 * with a mouse the menu opens on right-click). While selecting, dragging is off and a tap ticks.
 */
export function BoardView({
  groups,
  infos,
  canEdit,
  manual,
  emptyProject,
  initialPage = 0,
  onPageChange,
  onAction,
  onDrop,
  onAddTask,
  onColumnMenu,
  canEditStatuses: canEditStatusesProp,
  swimlanes,
}: BoardViewProps) {
  const canEditStatuses = canEdit && (canEditStatusesProp ?? true);
  const { fontScale } = useWindowDimensions();
  const { contentWidth: width, wide } = useLayout();
  const largeText = fontScale >= 1.3;
  const reduceMotion = useReduceMotion();
  const { colors } = useColorScheme();
  // At accessibility text sizes: full width, no peek.
  // Wide web window: several statuses side by side at a fixed width.
  const colW = wide ? WIDE_COLUMN : largeText ? width - GUTTER * 2 : width - GUTTER - PEEK;
  const interval = colW + GAP;
  // F-5j: no trailing "Add status" page; each status's ⋯ menu has "Add status after".
  const pages = groups.length;

  const [page, setPage] = React.useState(Math.min(initialPage, Math.max(0, pages - 1)));
  const [drag, setDrag] = React.useState<{
    id: string;
    w: number;
    /** Swimlanes: the lane the card was lifted from (other lanes dim). */
    lane: string;
    /** M3 Linked task: statuses it may be dropped in (others dim, "Follows its original"). */
    allowed: ReadonlySet<string> | null;
  } | null>(null);
  const infosRef = React.useRef(infos);
  React.useEffect(() => {
    infosRef.current = infos;
  }, [infos]);
  useInProgress(drag !== null);
  const [dragCol, setDragCol] = React.useState(-1);
  const [boardH, setBoardH] = React.useState(0);

  const hRef = useAnimatedRef<Animated.ScrollView>();
  const hScroll = useSharedValue(0);
  const vScroll = useSharedValue<Record<string, number>>({});
  const columnLayouts = useSharedValue<Record<string, ColumnLayout>>({});
  const cardLayouts = useSharedValue<Record<string, CardLayout>>({});
  const columnIds = useSharedValue<string[]>([]);
  const columnTaskIds = useSharedValue<Record<string, string[]>>({});
  const geom = useSharedValue({ interval, pad: GUTTER, colW });

  // Drag state (UI thread).
  const dragId = useSharedValue<string | null>(null);
  const origin = useSharedValue({ x: 0, y: 0, pageX: 0, pageY: 0, w: 0, h: 0 });
  const finger = useSharedValue({ x: 0, y: 0, tx: 0, ty: 0 });
  const target = useSharedValue({ col: -1, index: -1 });
  const hEdge = useSharedValue(0);
  const vEdge = useSharedValue({ col: -1, dir: 0 });

  const columnRefs = React.useRef(new Map<string, Animated.ScrollView | null>());
  const groupsRef = React.useRef(groups);
  React.useEffect(() => {
    groupsRef.current = groups;
    columnIds.set(groups.map((g) => g.column.id));
    columnTaskIds.set(
      Object.fromEntries(groups.map((g) => [g.column.id, g.tasks.map((t) => t.id)])),
    );
  }, [groups, columnIds, columnTaskIds]);
  React.useEffect(() => {
    geom.set({ interval, pad: GUTTER, colW });
  }, [interval, colW, geom]);

  const scrollToPage = React.useCallback(
    (index: number, animated = true) => {
      const clamped = Math.max(0, Math.min(index, pages - 1));
      hRef.current?.scrollTo({ x: clamped * interval, animated });
      setPage(clamped);
      if (clamped < groupsRef.current.length) onPageChange?.(clamped);
    },
    [hRef, interval, pages, onPageChange],
  );

  // Statuses removed (deleted here, in J6 or by another phone): never leave the board past the
  // end. Adjusted during render (no effect round trip).
  const lastColumn = Math.max(0, groups.length - 1);
  const [columnCount, setColumnCount] = React.useState(groups.length);
  if (columnCount !== groups.length) {
    setColumnCount(groups.length);
    if (groups.length < columnCount && page > lastColumn) setPage(lastColumn);
  }
  const shownPage = Math.min(page, lastColumn);
  React.useEffect(() => {
    hRef.current?.scrollTo({ x: Math.min(page, lastColumn) * interval, animated: false });
    onPageChange?.(Math.min(page, lastColumn));
    // Only when the number of statuses changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length]);

  // Keep the initial page after layout (e.g. coming back to the screen).
  const didInit = React.useRef(false);
  const onContentLayout = () => {
    if (didInit.current) return;
    didInit.current = true;
    if (page > 0) hRef.current?.scrollTo({ x: page * interval, animated: false });
  };

  const onHScroll = useAnimatedScrollHandler((e) => {
    hScroll.set(e.contentOffset.x);
  });

  // ---------- JS side of the drag: lift, target change, edges, drop ----------

  // Floating copy width = card width (column minus its 8 pt inner padding on each side).
  const lift = React.useCallback(
    (id: string, lane: string) => {
      const allowed = infosRef.current.get(id)?.allowedColumnIds;
      setDrag({ id, w: colW - 16, lane, allowed: allowed ? new Set(allowed) : null });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [colW],
  );
  const dragRef = React.useRef(drag);
  React.useEffect(() => {
    dragRef.current = drag;
  }, [drag]);

  const targetChanged = React.useCallback((col: number, prev: number) => {
    setDragCol(col);
    if (col >= 0 && prev >= 0 && col !== prev) void Haptics.selectionAsync();
  }, []);

  // Latest callbacks, read from stable handlers (the drag handlers must not change identity).
  const callbacks = React.useRef({ onAction, onDrop });
  React.useEffect(() => {
    callbacks.current = { onAction, onDrop };
  }, [onAction, onDrop]);

  const findTask = React.useCallback((id: string): TaskDoc | undefined => {
    for (const g of groupsRef.current) {
      const t = g.tasks.find((x) => x.id === id);
      if (t) return t;
    }
    return undefined;
  }, []);

  const endDrag = React.useCallback(() => {
    setDrag(null);
    setDragCol(-1);
  }, []);

  const drop = React.useCallback(
    (id: string, col: number, index: number) => {
      const task = findTask(id);
      const group = groupsRef.current[col];
      const allowed = dragRef.current?.allowed ?? null;
      endDrag();
      if (!task || !group) return;
      // A Linked task follows its original: other statuses spring it back (12A.6).
      if (allowed && !allowed.has(group.column.id)) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return;
      }
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      callbacks.current.onDrop(task, group.column.id, index);
    },
    [findTask, endDrag],
  );

  /** Held and let go without moving: a finger selects; a mouse still gets the menu. */
  const held = React.useCallback(
    (id: string) => {
      endDrag();
      const task = findTask(id);
      if (task) callbacks.current.onAction(task, { kind: isTouchInput() ? 'select' : 'menu' });
    },
    [findTask, endDrag],
  );

  const openTask = React.useCallback(
    (id: string) => {
      const task = findTask(id);
      if (task) callbacks.current.onAction(task, { kind: 'open' });
    },
    [findTask],
  );

  // Auto page within 24 pt of the screen edge after 400 ms (§14.1).
  const [edgeDir, setEdgeDir] = React.useState(0);
  React.useEffect(() => {
    if (edgeDir === 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const current = Math.round(hScroll.get() / interval);
      const next = Math.max(0, Math.min(current + edgeDir, groupsRef.current.length - 1));
      logDrag(`edge dir=${edgeDir} page ${current} -> ${next}`);
      if (next !== current) hRef.current?.scrollTo({ x: next * interval, animated: true });
      timer = setTimeout(step, 700);
    };
    timer = setTimeout(step, 400);
    return () => clearTimeout(timer);
  }, [edgeDir, hScroll, interval, hRef]);

  // Auto scroll within 48 pt of a column's top/bottom edge.
  const [vEdgeState, setVEdgeState] = React.useState({ col: -1, dir: 0 });
  React.useEffect(() => {
    if (vEdgeState.dir === 0 || vEdgeState.col < 0) return;
    const columnId = groupsRef.current[vEdgeState.col]?.column.id;
    if (!columnId) return;
    const timer = setInterval(() => {
      const y = vScroll.get()[columnId] ?? 0;
      columnRefs.current
        .get(columnId)
        ?.scrollTo({ y: Math.max(0, y + vEdgeState.dir * 10), animated: false });
    }, 16);
    return () => clearInterval(timer);
  }, [vEdgeState, vScroll]);

  useAnimatedReaction(
    () => target.get().col,
    (col, prev) => {
      if (dragId.get() !== null && col !== prev) scheduleOnRN(targetChanged, col, prev ?? -1);
    },
  );
  useAnimatedReaction(
    () => hEdge.get(),
    (dir, prev) => {
      if (dir !== prev) scheduleOnRN(setEdgeDir, dir);
    },
  );
  useAnimatedReaction(
    () => vEdge.get(),
    (v, prev) => {
      if (!prev || v.dir !== prev.dir || v.col !== prev.col) scheduleOnRN(setVEdgeState, v);
    },
  );

  /**
   * Target column and index from the finger position. Runs on the UI thread.
   * Keep this above every worklet that calls it: the worklets Babel plugin turns a
   * 'worklet' function declaration into a non-hoisted binding, so a worklet defined
   * earlier captures `undefined` ("undefined is not a function" on the UI thread).
   */
  function computeTarget() {
    'worklet';
    const o = origin.get();
    const f = finger.get();
    const g = geom.get();
    const ids = columnIds.get();
    const rel = f.x - o.pageX + hScroll.get() - g.pad;
    let col = Math.floor(rel / g.interval);
    col = Math.max(0, Math.min(col, ids.length - 1));
    const columnId = ids[col];
    if (columnId === undefined) {
      target.set({ col: -1, index: -1 });
      return;
    }
    // Horizontal edges.
    const localX = f.x - o.pageX;
    hEdge.set(localX < EDGE ? -1 : localX > o.w - EDGE ? 1 : 0);
    const layout = columnLayouts.get()[columnId];
    if (!layout) {
      target.set({ col, index: 0 });
      return;
    }
    const localY = f.y - o.pageY - layout.top;
    vEdge.set({
      col,
      dir: localY < V_EDGE ? -1 : localY > layout.height - V_EDGE ? 1 : 0,
    });
    const contentY = localY + (vScroll.get()[columnId] ?? 0);
    const taskIds = (columnTaskIds.get()[columnId] ?? []).filter((id) => id !== dragId.get());
    const cards = cardLayouts.get();
    let index = 0;
    for (const id of taskIds) {
      const c = cards[id];
      if (!c) continue;
      if (contentY > c.y + c.h / 2) index += 1;
      else break;
    }
    const t = target.get();
    if (t.col !== col || t.index !== index) target.set({ col, index });
  }

  // Scrolling under a still finger (auto page / auto scroll) moves the target too.
  useAnimatedReaction(
    () => [hScroll.get(), vScroll.get()] as const,
    () => {
      if (dragId.get() !== null) computeTarget();
    },
  );

  // ---------- drop indicator and floating card ----------

  const indicatorStyle = useAnimatedStyle(() => {
    const t = target.get();
    const ids = columnIds.get();
    const columnId = ids[t.col];
    if (dragId.get() === null || t.col < 0 || columnId === undefined) return { opacity: 0 };
    const g = geom.get();
    const layout = columnLayouts.get()[columnId] ?? { top: 0, height: 0 };
    const taskIds = (columnTaskIds.get()[columnId] ?? []).filter((id) => id !== dragId.get());
    const cards = cardLayouts.get();
    let y = 0;
    const next = taskIds[t.index];
    const prev = taskIds[t.index - 1];
    if (next && cards[next]) y = cards[next].y - GAP / 2;
    else if (prev && cards[prev]) y = cards[prev].y + cards[prev].h + GAP / 2;
    const top = layout.top + y - (vScroll.get()[columnId] ?? 0);
    return {
      opacity: 1,
      transform: [
        { translateX: g.pad + t.col * g.interval - hScroll.get() + 4 },
        { translateY: Math.max(layout.top, Math.min(top, layout.top + layout.height)) - 1.5 },
      ],
      width: g.colW - 8,
    };
  });

  const ghostStyle = useAnimatedStyle(() => {
    const o = origin.get();
    const f = finger.get();
    return {
      opacity: dragId.get() === null ? 0 : 1,
      transform: [
        { translateX: o.x + f.tx },
        { translateY: o.y + f.ty },
        { scale: reduceMotion ? 1 : 1.03 },
      ],
    };
  });

  const dragging = drag !== null;
  const ghostInfo = drag ? infos.get(drag.id) : undefined;

  const shared: DragShared = React.useMemo(
    () => ({
      hRef,
      dragId,
      origin,
      finger,
      target,
      hEdge,
      vEdge,
      cardLayouts,
      computeTarget,
      lift,
      drop,
      held,
      openTask,
      endDrag,
    }),
    // Shared values and the animated ref are stable; computeTarget only reads them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lift, drop, held, openTask, endDrag],
  );

  return (
    <View testID={TestIds.board.view} className="flex-1">
      {/* Wide web window with every status in view: nothing to jump to. */}
      {wide && pages * interval + GUTTER * 2 <= width ? null : (
        <StatusStrip
          groups={groups}
          current={shownPage}
          onSelect={scrollToPage}
          dragTarget={dragCol}
          dimmedIds={drag?.allowed ?? null}
        />
      )}
      <View
        testID={swimlanes ? TestIds.swimlanes.view : undefined}
        className="flex-1"
        onLayout={(e) => setBoardH(e.nativeEvent.layout.height)}
      >
        <Animated.ScrollView
          keyboardShouldPersistTaps="handled"
          ref={hRef}
          horizontal
          scrollEnabled={!dragging}
          showsHorizontalScrollIndicator={false}
          snapToInterval={interval}
          decelerationRate="fast"
          disableIntervalMomentum
          onScroll={onHScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={(e) => {
            const next = Math.round(e.nativeEvent.contentOffset.x / interval);
            setPage(next);
            if (next < groupsRef.current.length) onPageChange?.(next);
          }}
          onContentSizeChange={onContentLayout}
          contentContainerStyle={{
            paddingLeft: GUTTER,
            paddingRight: wide ? GUTTER : width - colW - GUTTER,
            gap: GAP,
          }}
        >
          {groups.map((g, i) => (
            <BoardColumnView
              key={g.column.id}
              group={g}
              index={i}
              width={colW}
              height={boardH}
              infos={infos}
              canEdit={canEdit}
              manual={manual}
              largeText={largeText}
              showAddFirst={emptyProject && i === 0}
              highlighted={dragCol === i}
              draggingId={drag?.id ?? null}
              followsOriginal={!!drag?.allowed && !drag.allowed.has(g.column.id)}
              dragLane={drag?.lane || null}
              swimlanes={swimlanes}
              columnRefs={columnRefs}
              vScroll={vScroll}
              columnLayouts={columnLayouts}
              groups={groups}
              shared={shared}
              onAction={onAction}
              onAddTask={onAddTask}
              onColumnMenu={onColumnMenu}
              canEditStatuses={canEditStatuses}
            />
          ))}
        </Animated.ScrollView>
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: 0,
              top: 0,
              height: 3,
              borderRadius: 2,
              backgroundColor: manual ? colors.primary : 'transparent',
            },
            indicatorStyle,
          ]}
        />
        {ghostInfo && drag ? (
          <Animated.View
            testID={TestIds.board.dragGhost}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[
              {
                position: 'absolute',
                left: 0,
                top: 0,
                width: drag.w,
                elevation: 8,
                shadowColor: '#000',
                shadowOpacity: 0.18,
                shadowRadius: 12,
                shadowOffset: { width: 0, height: 8 },
              },
              ghostStyle,
            ]}
          >
            <TaskCardBody info={ghostInfo} largeText={largeText} lifted />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

type DragShared = {
  hRef: ReturnType<typeof useAnimatedRef<Animated.ScrollView>>;
  dragId: SharedValue<string | null>;
  origin: SharedValue<{ x: number; y: number; pageX: number; pageY: number; w: number; h: number }>;
  finger: SharedValue<{ x: number; y: number; tx: number; ty: number }>;
  target: SharedValue<{ col: number; index: number }>;
  hEdge: SharedValue<number>;
  vEdge: SharedValue<{ col: number; dir: number }>;
  cardLayouts: SharedValue<Record<string, CardLayout>>;
  computeTarget(): void;
  lift(id: string, lane: string): void;
  drop(id: string, col: number, index: number): void;
  held(id: string): void;
  openTask(id: string): void;
  endDrag(): void;
};

type BoardColumnViewProps = {
  group: BoardColumn;
  index: number;
  width: number;
  /** Columns get the board's height so each scrolls on its own. */
  height: number;
  infos: ReadonlyMap<string, CardInfo>;
  canEdit: boolean;
  manual: boolean;
  largeText: boolean;
  showAddFirst: boolean;
  highlighted: boolean;
  draggingId: string | null;
  columnRefs: React.RefObject<Map<string, Animated.ScrollView | null>>;
  vScroll: SharedValue<Record<string, number>>;
  columnLayouts: SharedValue<Record<string, ColumnLayout>>;
  groups: readonly BoardColumn[];
  shared: DragShared;
  onAction(task: TaskDoc, action: CardAction): void;
  onAddTask(columnId: string): void;
  onColumnMenu(column: Column): void;
  canEditStatuses: boolean;
  /** A lifted Linked task can't go here: dim to 40% and say "Follows its original". */
  followsOriginal: boolean;
  dragLane: string | null;
  swimlanes?: SwimlaneProps;
};

const BoardColumnView = React.memo(function BoardColumnView({
  group,
  width,
  height,
  infos,
  canEdit,
  manual,
  largeText,
  showAddFirst,
  highlighted,
  draggingId,
  columnRefs,
  vScroll,
  columnLayouts,
  groups,
  shared,
  onAction,
  onAddTask,
  onColumnMenu,
  canEditStatuses,
  followsOriginal,
  dragLane,
  swimlanes,
}: BoardColumnViewProps) {
  const { column, tasks } = group;
  const columnId = column.id;
  // Off while a card is dragged, so dragging it down never starts a refresh.
  const refreshControl = usePullToRefresh({ enabled: draggingId === null });
  const { selecting, selection } = useSelecting();
  const drawn = useGrowingCount(tasks.length);
  const onScroll = useAnimatedScrollHandler((e) => {
    vScroll.modify((v) => {
      'worklet';
      v[columnId] = e.contentOffset.y;
      return v;
    });
  });
  return (
    <View
      testID={TestIds.board.column(columnId)}
      // Keep the column in the native tree so tests and a11y tools can find it.
      collapsable={false}
      style={{
        width,
        height: height > 0 ? height - 8 : undefined,
        opacity: followsOriginal ? 0.4 : 1,
      }}
      className={cn(
        'mt-2 rounded-group bg-muted pt-1',
        highlighted && !followsOriginal && 'bg-primary-tint',
      )}
    >
      {followsOriginal ? (
        <Text
          testID={TestIds.linked.followsOriginal(columnId)}
          variant="footnote"
          className="px-3 pt-1 text-muted-foreground"
        >
          {LS.linked.followsOriginal}
        </Text>
      ) : null}
      <View className="min-h-12 flex-row items-center gap-2 pl-3 pr-1">
        {/* "Name · n" like every group header (audit F15); the column keeps the larger title. */}
        <Text variant="headline" role="heading" className="flex-1" numberOfLines={2}>
          {column.name}
          <Text variant="headline" className="text-muted-foreground">
            {` · ${formatNumber(tasks.length)}`}
          </Text>
        </Text>
        {selecting ? (
          tasks.length > 0 ? (
            <SelectAllIn
              id={columnId}
              group={column.name}
              onPress={() => selection?.add(tasks.map(selectionKey))}
            />
          ) : null
        ) : canEdit && (canEditStatuses || column.category === 'done') ? (
          <Pressable
            testID={TestIds.board.columnMenu(columnId)}
            onPress={() => onColumnMenu(column)}
            role="button"
            accessibilityLabel={fmt(BS.columnMenu.label, { status: column.name })}
            className="size-12 items-center justify-center rounded-full active:bg-accent"
          >
            <Icon as={Ellipsis} size="md" className="text-muted-foreground" />
          </Pressable>
        ) : null}
      </View>
      <View
        className="flex-1"
        onLayout={(e) => {
          const { y, height } = e.nativeEvent.layout;
          columnLayouts.modify((v) => {
            'worklet';
            // + 8: the column's top margin inside the horizontal scroll view.
            v[columnId] = { top: y + 8, height };
            return v;
          });
        }}
      >
        <Animated.ScrollView
          keyboardShouldPersistTaps="handled"
          ref={(r: Animated.ScrollView | null) => {
            columnRefs.current.set(columnId, r);
          }}
          refreshControl={refreshControl}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={COLUMN_CONTENT}
        >
          {swimlanes && tasks.length > 0 ? (
            swimlanes.lanes.map((lane, laneIndex) => {
              const list = swimlanes.cells.get(columnId)?.get(lane.key) ?? [];
              const collapsed = swimlanes.collapsed.has(lane.key);
              const firstLane = laneIndex === 0;
              return (
                <View
                  key={lane.key}
                  testID={TestIds.swimlanes.lane(columnId, lane.key)}
                  style={{ opacity: dragLane && dragLane !== lane.key ? 0.4 : 1 }}
                  className="gap-2"
                >
                  <LaneHeader
                    lane={lane}
                    count={list.length}
                    collapsed={collapsed}
                    first={firstLane}
                    swimlanes={swimlanes}
                    action={
                      selecting && list.length > 0
                        ? {
                            label: BKS.selectAll,
                            accessibilityLabel: fmt(BKS.selectAllIn, {
                              group: `${column.name}, ${lane.title}`,
                            }),
                            testID: TestIds.bulk.selectAllIn(`${columnId}-${lane.key}`),
                            onPress: () => selection?.add(list.map(selectionKey)),
                          }
                        : null
                    }
                  />
                  {collapsed
                    ? null
                    : list.map((task, i) => {
                        const info = infos.get(task.id);
                        if (!info) return null;
                        return (
                          <DraggableCard
                            key={`${lane.key}:${task.id}`}
                            task={task}
                            info={info}
                            first={i === 0}
                            last={i === list.length - 1}
                            canEdit={canEdit}
                            manual={false}
                            largeText={largeText}
                            dimmed={draggingId === task.id}
                            groups={groups}
                            shared={shared}
                            onAction={onAction}
                            lane={lane.key}
                            lanePrefix={fmt(LS.lanes.cardPrefix, { name: lane.title })}
                          />
                        );
                      })}
                </View>
              );
            })
          ) : tasks.length === 0 ? (
            <View
              className="items-center gap-3 px-2 py-6"
              testID={TestIds.board.columnEmpty(columnId)}
            >
              <Text variant="muted">{BS.emptyColumn}</Text>
              {showAddFirst && canEdit ? (
                <Button
                  testID={TestIds.board.addFirstTask}
                  className="self-stretch"
                  onPress={() => onAddTask(columnId)}
                >
                  {/* flex-1: the label takes the stretched button's width instead of its own
                      measured width, which Android measured narrower than it draws the medium
                      weight ("Add your first" with "task" clipped on the Pixel). */}
                  <Text className="flex-1">{BS.addFirstTask}</Text>
                </Button>
              ) : null}
            </View>
          ) : (
            tasks.slice(0, drawn).map((task, i) => {
              const info = infos.get(task.id);
              if (!info) return null;
              return (
                <DraggableCard
                  key={task.id}
                  task={task}
                  info={info}
                  first={i === 0}
                  last={i === tasks.length - 1}
                  canEdit={canEdit}
                  manual={manual}
                  largeText={largeText}
                  dimmed={draggingId === task.id}
                  groups={groups}
                  shared={shared}
                  onAction={onAction}
                />
              );
            })
          )}
          {canEdit ? (
            <Pressable
              testID={TestIds.board.addTask(columnId)}
              onPress={() => onAddTask(columnId)}
              disabled={selecting}
              role="button"
              accessibilityLabel={fmt(BS.addTaskLabel, { status: column.name })}
              accessibilityState={{ disabled: selecting }}
              className={cn(
                'min-h-12 flex-row items-center gap-2 rounded-control px-2 active:bg-accent',
                selecting && 'opacity-40',
              )}
            >
              <Icon as={Plus} size="md" scaleWithText className="text-primary" />
              <Text className="flex-1 text-primary">{BS.addTask.replace('+ ', '')}</Text>
            </Pressable>
          ) : null}
        </Animated.ScrollView>
      </View>
    </View>
  );
});

/** "Select all" of one Status, in the place of its ⋯ while selecting (KD-48). */
function SelectAllIn({ id, group, onPress }: { id: string; group: string; onPress(): void }) {
  return (
    <Pressable
      testID={TestIds.bulk.selectAllIn(id)}
      onPress={onPress}
      role="button"
      accessibilityLabel={fmt(BKS.selectAllIn, { group })}
      className="min-h-12 min-w-12 justify-center rounded-control px-2 active:bg-accent"
    >
      <Text variant="subhead" className="font-semibold text-primary">
        {BKS.selectAll}
      </Text>
    </Pressable>
  );
}

type DraggableCardProps = {
  task: TaskDoc;
  info: CardInfo;
  first: boolean;
  last: boolean;
  canEdit: boolean;
  manual: boolean;
  largeText: boolean;
  dimmed: boolean;
  groups: readonly BoardColumn[];
  shared: DragShared;
  onAction(task: TaskDoc, action: CardAction): void;
  /** Swimlanes: the lane this copy of the card sits in, and its label prefix ("Lane Amit. "). */
  lane?: string;
  lanePrefix?: string;
};

const DraggableCard = React.memo(function DraggableCard({
  task,
  info,
  first,
  last,
  canEdit,
  manual,
  largeText,
  dimmed,
  groups,
  shared,
  onAction,
  lane,
  lanePrefix,
}: DraggableCardProps) {
  const { hRef, dragId, origin, finger, target, hEdge, vEdge, cardLayouts } = shared;
  const id = task.id;
  const ticked = useTicked(selectionKey(task));
  const selecting = ticked !== null;
  const [pressed, setPressed] = React.useState(false);
  // Column under the finger when the drag lifted. Edge auto-paging can carry the card to another
  // column with the finger held still, so "moved" also means "the target column changed".
  const startCol = useSharedValue(-1);

  const gesture = React.useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(canEdit && !selecting)
      .onStart((e) => {
        const m = measure(hRef);
        if (!m) return;
        const cardX = e.absoluteX - e.x;
        const cardY = e.absoluteY - e.y;
        const layout = cardLayouts.get()[id];
        origin.set({
          x: cardX - m.pageX,
          y: cardY - m.pageY,
          pageX: m.pageX,
          pageY: m.pageY,
          w: m.width,
          h: layout?.h ?? 0,
        });
        finger.set({ x: e.absoluteX, y: e.absoluteY, tx: 0, ty: 0 });
        dragId.set(id);
        target.set({ col: -1, index: -1 });
        shared.computeTarget();
        startCol.set(target.get().col);
        scheduleOnRN(logDrag, `start x=${Math.round(e.absoluteX)} col=${target.get().col}`);
        scheduleOnRN(shared.lift, id, lane ?? '');
      })
      .onUpdate((e) => {
        finger.set({ x: e.absoluteX, y: e.absoluteY, tx: e.translationX, ty: e.translationY });
        shared.computeTarget();
      })
      .onEnd((e, success) => {
        const t = target.get();
        const moved =
          Math.hypot(e.translationX, e.translationY) > MOVE_SLOP ||
          (t.col >= 0 && t.col !== startCol.get());
        scheduleOnRN(
          logDrag,
          `end success=${success} tx=${Math.round(e.translationX)} ty=${Math.round(e.translationY)} x=${Math.round(e.absoluteX)} startCol=${startCol.get()} col=${t.col} index=${t.index} moved=${moved}`,
        );
        // A cancelled pan (another view took the touch) never selects.
        if (!moved && !success) scheduleOnRN(shared.endDrag);
        else if (!moved) scheduleOnRN(shared.held, id);
        else if (t.col >= 0) scheduleOnRN(shared.drop, id, t.col, t.index);
        else scheduleOnRN(shared.endDrag);
      })
      .onFinalize((_e, success) => {
        if (dragId.get() === id) scheduleOnRN(logDrag, `finalize success=${success}`);
        if (dragId.get() === id) {
          dragId.set(null);
          target.set({ col: -1, index: -1 });
          hEdge.set(0);
          vEdge.set({ col: -1, dir: 0 });
          scheduleOnRN(shared.endDrag);
        }
      });
    startDrag(pan, 300);

    const tap = Gesture.Tap()
      .maxDuration(280)
      .onBegin(() => {
        scheduleOnRN(setPressed, true);
      })
      .onFinalize((_e, success) => {
        scheduleOnRN(setPressed, false);
        if (success) scheduleOnRN(shared.openTask, id);
      });

    // No drag for Viewers (F3) or while selecting: holding only selects.
    const viewerPress = Gesture.LongPress()
      .enabled(!canEdit || selecting)
      .minDuration(300)
      .onStart(() => {
        scheduleOnRN(shared.held, id);
      });

    return Gesture.Race(pan, viewerPress, tap);
    // Shared values from shared are stable; setPressed is a state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, id, shared, startCol, lane, selecting]);

  // Screen-reader custom actions (§17): Open, Move to {status}, Complete, Move up / down.
  const actions = React.useMemo(() => {
    if (selecting) return [{ name: 'activate', label: BKS.select }];
    const list: { name: string; label: string }[] = [
      { name: 'activate', label: BS.card.open },
      { name: 'select', label: BKS.select },
      { name: 'menu', label: BS.card.moveTo },
    ];
    const allowed = info.allowedColumnIds ? new Set(info.allowedColumnIds) : null;
    if (canEdit) {
      for (const g of groups) {
        if (g.column.id !== task.columnId && (!allowed || allowed.has(g.column.id)))
          list.push({
            name: `move:${g.column.id}`,
            label: fmt(BS.card.moveToStatus, { status: g.column.name }),
          });
      }
      // Linked tasks: no Complete (12A.6).
      if (!info.linked)
        list.push({
          name: 'complete',
          label: task.statusCategory === 'done' ? BS.card.reopen : BS.card.complete,
        });
      if (manual && !first) list.push({ name: 'up', label: BS.card.moveUp });
      if (manual && !last) list.push({ name: 'down', label: BS.card.moveDown });
    }
    return list;
  }, [
    canEdit,
    groups,
    task.columnId,
    task.statusCategory,
    manual,
    first,
    last,
    info.allowedColumnIds,
    info.linked,
    selecting,
  ]);

  const onA11yAction = (e: AccessibilityActionEvent) => {
    const name = e.nativeEvent.actionName;
    if (name === 'activate') onAction(task, { kind: 'open' });
    else if (name === 'select' || name === 'longpress') onAction(task, { kind: 'select' });
    else if (name === 'menu') onAction(task, { kind: 'menu' });
    else if (name === 'complete') onAction(task, { kind: 'complete' });
    else if (name === 'up') onAction(task, { kind: 'up' });
    else if (name === 'down') onAction(task, { kind: 'down' });
    else if (name.startsWith('move:')) onAction(task, { kind: 'move', columnId: name.slice(5) });
  };

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID={TestIds.board.card(id)}
        accessible
        {...tickedProps(ticked)}
        accessibilityLabel={`${lanePrefix ?? ''}${info.label}`}
        accessibilityHint={selecting ? BKS.rowHint : BS.card.hint}
        accessibilityActions={actions}
        onAccessibilityAction={onA11yAction}
        {...cardInputProps({
          onSelect: () => onAction(task, { kind: 'select' }),
          onMenu: () => onAction(task, { kind: selecting ? 'select' : 'menu' }),
        })}
        onLayout={(e) => {
          const { y, height } = e.nativeEvent.layout;
          cardLayouts.modify((v) => {
            'worklet';
            v[id] = { y, h: height };
            return v;
          });
        }}
        style={{ opacity: dimmed ? 0.35 : 1 }}
      >
        <TaskCardBody
          info={info}
          largeText={largeText}
          ticked={ticked}
          className={pressed ? 'bg-accent' : undefined}
        />
      </Animated.View>
    </GestureDetector>
  );
});

/**
 * Lane header inside a column (12A.12): the shared `GroupHeader` ("NAME · n", trailing chevron)
 * with the avatar, priority icon or tag dot in front. Tap toggles; long-press and the
 * screen-reader actions collapse / expand all lanes. Announced as a heading so screen readers can
 * jump from lane to lane; the label says the state.
 */
function LaneHeader({
  lane,
  count,
  collapsed,
  first,
  swimlanes,
  action,
}: {
  lane: Lane;
  count: number;
  collapsed: boolean;
  first: boolean;
  swimlanes: SwimlaneProps;
  /** "Select all" of this Status in this lane, while selecting (KD-48). */
  action: React.ComponentProps<typeof GroupHeader>['action'];
}) {
  const countText = plural(count, { one: LS.table.countOne, other: LS.table.count });
  return (
    <GroupHeader
      testID={TestIds.swimlanes.laneToggle(lane.key)}
      placement="column"
      action={action}
      first={first}
      title={lane.title}
      count={count}
      leading={
        lane.kind === 'person' ? (
          <PersonAvatar name={lane.title} size="sm" />
        ) : lane.kind === 'priority' && lane.priority ? (
          <PriorityIcon priority={lane.priority} />
        ) : lane.kind === 'tag' ? (
          <View className="size-2.5 rounded-full bg-primary" />
        ) : null
      }
      expanded={!collapsed}
      onToggle={() => swimlanes.onToggle(lane.key)}
      onLongPress={swimlanes.onLaneMenu}
      heading
      accessibilityLabel={fmt(LS.lanes.headerLabel, {
        name: lane.title,
        count: countText,
        state: collapsed ? LS.lanes.collapsed : LS.lanes.expanded,
      })}
      accessibilityHint={collapsed ? LS.lanes.hintExpand : LS.lanes.hintCollapse}
      accessibilityActions={LANE_ACTIONS}
      onAccessibilityAction={(e) => {
        const name = e.nativeEvent.actionName;
        if (name === 'collapseAll') swimlanes.onCollapseAll();
        else if (name === 'expandAll') swimlanes.onExpandAll();
        else swimlanes.onToggle(lane.key);
      }}
    />
  );
}

const LANE_ACTIONS = [
  { name: 'activate' },
  { name: 'collapseAll', label: LS.lanes.collapseAll },
  { name: 'expandAll', label: LS.lanes.expandAll },
];
