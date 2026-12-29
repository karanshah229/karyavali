import { UserRound } from 'lucide-react-native';
import * as React from 'react';
import {
  FlatList,
  Pressable,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { Icon } from '@/components/ui/icon';
import { TestIds } from '@/constants/test-ids';
import { useProjectRole, useWriteErrors } from '@/data';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import {
  BOARD_GAP,
  BOARD_GUTTER,
  COLUMN_CONTENT,
  ColumnAddTask,
  ColumnHeader,
  SelectAllIn,
  useBoardLayout,
} from '@/features/board/components/board-parts';
import { StatusStrip } from '@/features/board/components/status-strip';
import { TaskCardBody } from '@/features/board/components/task-card';
import { cardInfo, type CardContext } from '@/features/board/domain/card';
import { BS } from '@/features/board/strings';
import { BKS, selectionKey, tickedProps, useSelecting, useTicked } from '@/features/bulk/rows';
import { ProjectIcon } from '@/features/projects/components/project-icon';
import { PS } from '@/features/projects/strings';
import type { PeopleDirectory } from '@/features/tasks/hooks/use-people-directory';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { S } from '@/i18n';
import { holdInputProps, withShift } from '@/lib/pointer-input';

import { myTasksStrings as M } from '../strings';

import type { ProjectColumn } from '../domain/sections';

/** A tap on the strip slides this many columns at most; further away it jumps. */
const SLIDE_MAX = 3;
/** How long the strip keeps showing the column that was tapped, while the board slides to it. */
const SLIDE_MS = 1000;
/** Subtask numbers come from the task itself: only my own subtasks are known here. */
const NO_CHILDREN: CardContext['children'] = new Map();

/** What a card needs that is not in its task or project. The same object until something changes. */
type CardExtras = {
  pinned: ReadonlySet<string>;
  failed: ReadonlySet<string>;
  directory: PeopleDirectory;
  nowMs: number;
};

type CardHandlers = {
  onOpen(task: TaskDoc): void;
  /** Complete or reopen, from the screen reader's actions. */
  onToggle(task: TaskDoc): void;
  /** Right-click: the same menu as in List. */
  onMenu(task: TaskDoc): void;
};

type MyTasksBoardProps = CardHandlers & {
  columns: readonly ProjectColumn[];
  projectsById: ReadonlyMap<string, ProjectDoc>;
  /** Projects where I only have single tasks: a person icon and no "Add task". */
  taskOnly: ReadonlySet<string>;
  pinned: ReadonlySet<string>;
  directory: PeopleDirectory;
  nowMs: number;
  onAddTask(projectId: string): void;
};

/**
 * My Tasks as a Board (KD-68): one column per project, with the parts of a project's Board. Nothing
 * is dragged here: a drop in another column would move the task to another project. Holding a card
 * selects it. Only the columns and cards near the screen are drawn, so it stays quick with many
 * projects; it reads no tasks of its own.
 */
export function MyTasksBoard({
  columns,
  projectsById,
  taskOnly,
  pinned,
  directory,
  nowMs,
  onAddTask,
  ...handlers
}: MyTasksBoardProps) {
  const { onOpen, onToggle, onMenu } = handlers;
  const { width, wide, largeText, colW, interval } = useBoardLayout();
  const reduceMotion = useReduceMotion();
  const [height, setHeight] = React.useState(0);
  const errors = useWriteErrors((s) => s.errors);
  const extras = React.useMemo<CardExtras>(
    () => ({
      pinned,
      directory,
      nowMs,
      failed: new Set(errors.flatMap((e) => (e.taskId ? [e.taskId] : []))),
    }),
    [pinned, directory, nowMs, errors],
  );

  const list = React.useRef<FlatList<ProjectColumn>>(null);
  const offset = React.useRef(0);
  const slide = React.useRef<{ x: number; until: number } | null>(null);
  // The column in view, by project: columns come and go before it. No project until it is moved.
  const [at, setAt] = React.useState<{ projectId: string | null; index: number }>({
    projectId: null,
    index: 0,
  });
  const last = Math.max(0, columns.length - 1);
  const found = columns.findIndex((c) => c.projectId === at.projectId);
  const current = found >= 0 ? found : Math.min(at.index, last);

  // The last column can be the one in view.
  const endSpace = wide ? BOARD_GUTTER - BOARD_GAP : width - colW - BOARD_GUTTER - BOARD_GAP;
  const maxX = Math.max(0, BOARD_GUTTER + columns.length * interval + endSpace - width);

  const show = (index: number) => {
    const projectId = columns[index]?.projectId;
    if (projectId) setAt({ projectId, index });
  };
  const goTo = (index: number) => {
    const x = Math.min(index * interval, maxX);
    show(index);
    if (Math.abs(x - offset.current) < 2) return;
    slide.current = { x, until: Date.now() + SLIDE_MS };
    const animated = !reduceMotion && Math.abs(index - current) <= SLIDE_MAX;
    list.current?.scrollToOffset({ offset: x, animated });
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { x } = e.nativeEvent.contentOffset;
    offset.current = x;
    const to = slide.current;
    if (to) {
      const arrived = Math.abs(x - to.x) < 2;
      if (arrived || Date.now() > to.until) slide.current = null;
      if (arrived || slide.current) return;
    }
    const index = Math.max(0, Math.min(Math.round(x / interval), last));
    if (index !== current) show(index);
  };

  // Keep the same project in view when columns before it come or go, or the window changes.
  const before = React.useRef({ current, interval });
  const realign = React.useEffectEvent(() => {
    const was = before.current;
    if (was.current === current && was.interval === interval) return;
    const x =
      was.interval === interval
        ? offset.current + (current - was.current) * interval
        : current * interval;
    offset.current = Math.max(0, Math.min(x, maxX));
    list.current?.scrollToOffset({ offset: offset.current, animated: false });
  });
  const ids = columns.map((c) => c.projectId).join('|');
  React.useEffect(() => realign(), [ids, interval]);
  React.useEffect(() => {
    before.current = { current, interval };
  });

  const nameOf = (projectId: string) => projectsById.get(projectId)?.name || M.board.unknownProject;

  return (
    <View testID={TestIds.myTasksList.board} className="flex-1">
      {/* Wide web window with every project in view: nothing to jump to. */}
      {wide && maxX === 0 ? null : (
        <StatusStrip
          groups={columns.map((c) => ({
            column: { id: c.projectId, name: nameOf(c.projectId) },
            tasks: c.tasks,
          }))}
          current={current}
          onSelect={goTo}
          label={S.shell.tabs.projects}
          itemTestID={TestIds.myTasksList.stripItem}
        />
      )}
      <View className="flex-1" onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        <FlatList
          ref={list}
          testID={TestIds.myTasksList.boardColumns}
          horizontal
          data={columns}
          keyExtractor={(c) => c.projectId}
          renderItem={({ item }) => (
            <ProjectColumnView
              column={item}
              name={nameOf(item.projectId)}
              project={projectsById.get(item.projectId) ?? null}
              taskOnly={taskOnly.has(item.projectId)}
              width={colW}
              height={height}
              largeText={largeText}
              extras={extras}
              onOpen={onOpen}
              onToggle={onToggle}
              onMenu={onMenu}
              onAddTask={onAddTask}
            />
          )}
          getItemLayout={(_, index) => ({
            length: interval,
            offset: BOARD_GUTTER + index * interval,
            index,
          })}
          // What fills the window, then a screen or two to each side.
          initialNumToRender={Math.ceil(width / interval) + 1}
          maxToRenderPerBatch={3}
          windowSize={wide ? 3 : 5}
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          snapToInterval={interval}
          decelerationRate="fast"
          disableIntervalMomentum
          onScroll={onScroll}
          onScrollBeginDrag={() => {
            slide.current = null;
          }}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingLeft: BOARD_GUTTER, paddingRight: endSpace }}
        />
      </View>
    </View>
  );
}

type ProjectColumnViewProps = CardHandlers & {
  column: ProjectColumn;
  name: string;
  /** Null while this phone doesn't know the project. */
  project: ProjectDoc | null;
  taskOnly: boolean;
  width: number;
  height: number;
  largeText: boolean;
  extras: CardExtras;
  onAddTask(projectId: string): void;
};

const ProjectColumnView = React.memo(function ProjectColumnView({
  column: { projectId, tasks },
  name,
  project,
  taskOnly,
  width,
  height,
  largeText,
  extras,
  onOpen,
  onToggle,
  onMenu,
  onAddTask,
}: ProjectColumnViewProps) {
  const refreshControl = usePullToRefresh();
  const { selecting, selection } = useSelecting();
  const ctx = React.useMemo<CardContext>(
    () => ({
      projectKey: project?.key ?? '',
      approval: project ?? undefined,
      columns: project?.columns ?? [],
      tags: project?.tags ?? {},
      children: NO_CHILDREN,
      pinned: extras.pinned,
      failed: extras.failed,
      nowMs: extras.nowMs,
      person: (id) => {
        const p = extras.directory.person(id);
        return { name: p.name, avatarUrl: p.avatarUrl, dormant: p.dormant };
      },
    }),
    [project, extras],
  );
  return (
    <View
      testID={TestIds.myTasksList.column(projectId)}
      // Keep the column in the native tree so tests and a11y tools can find it.
      collapsable={false}
      style={{ width, height: height > 0 ? height - 8 : undefined, marginRight: BOARD_GAP }}
      className="mt-2 rounded-group bg-muted pt-1"
    >
      <ColumnHeader
        title={name}
        count={tasks.length}
        leading={
          <ProjectIcon name={name} color={project?.color} avatar={project?.avatar} size={24} />
        }
      >
        {selecting ? (
          <SelectAllIn
            id={projectId}
            group={name}
            onPress={() => selection?.add(tasks.map(selectionKey))}
          />
        ) : taskOnly ? (
          <View
            testID={TestIds.myTasksList.columnShared(projectId)}
            accessible
            role="img"
            accessibilityLabel={PS.list.subtitleSharedNoCount}
            className="size-12 items-center justify-center"
          >
            <Icon as={UserRound} size="sm" scaleWithText className="text-muted-foreground" />
          </View>
        ) : null}
      </ColumnHeader>
      <FlatList
        className="flex-1"
        data={tasks}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => (
          <Card
            task={item}
            projectName={name}
            ctx={ctx}
            largeText={largeText}
            onOpen={onOpen}
            onToggle={onToggle}
            onMenu={onMenu}
          />
        )}
        ListFooterComponent={
          project && !taskOnly ? (
            <AddTask project={project} disabled={selecting} onAddTask={onAddTask} />
          ) : undefined
        }
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        // The space between cards is part of each card's row, so what is not drawn keeps its size.
        contentContainerStyle={[COLUMN_CONTENT, { gap: 0 }]}
      />
    </View>
  );
});

/** "Add task", where I may add tasks. My role is read only while the column is near the screen. */
function AddTask({
  project,
  disabled,
  onAddTask,
}: {
  project: ProjectDoc;
  disabled: boolean;
  onAddTask(projectId: string): void;
}) {
  const { permissions } = useProjectRole(project);
  if (!permissions.editTasks) return null;
  return (
    <ColumnAddTask
      testID={TestIds.myTasksList.addTask(project.id)}
      column={project.name}
      disabled={disabled}
      onPress={() => onAddTask(project.id)}
    />
  );
}

type CardProps = CardHandlers & {
  task: TaskDoc;
  projectName: string;
  ctx: CardContext;
  largeText: boolean;
};

const Card = React.memo(function Card({
  task,
  projectName,
  ctx,
  largeText,
  onOpen,
  onToggle,
  onMenu,
}: CardProps) {
  const { selection } = useSelecting();
  const key = selectionKey(task);
  const ticked = useTicked(key);
  const info = React.useMemo(() => cardInfo(task, ctx), [task, ctx]);
  return (
    <View style={{ paddingBottom: BOARD_GAP }}>
      <Pressable
        testID={TestIds.myTasksList.card(task.id)}
        onPress={(e) => (ticked === null ? onOpen(task) : selection?.toggle(key, withShift(e)))}
        {...holdInputProps({
          onSelect: () => selection?.start(key),
          onMenu: () => (ticked === null ? onMenu(task) : selection?.start(key)),
        })}
        className="rounded-control"
        {...tickedProps(ticked)}
        accessibilityLabel={`${info.label}. ${projectName}`}
        accessibilityHint={ticked === null ? BS.card.hint : BKS.rowHint}
        accessibilityActions={
          ticked === null
            ? [
                { name: 'activate', label: BS.card.open },
                {
                  name: 'toggle',
                  label: task.statusCategory === 'done' ? BS.card.reopen : BS.card.complete,
                },
                { name: 'select', label: BKS.select },
              ]
            : [{ name: 'activate', label: BKS.select }]
        }
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName;
          if (ticked !== null) selection?.toggle(key);
          else if (name === 'toggle') onToggle(task);
          else if (name === 'select') selection?.start(key);
          else onOpen(task);
        }}
      >
        {({ pressed }) => (
          <TaskCardBody
            info={info}
            largeText={largeText}
            ticked={ticked}
            showStatus
            className={pressed ? 'bg-accent' : undefined}
          />
        )}
      </Pressable>
    </View>
  );
});
