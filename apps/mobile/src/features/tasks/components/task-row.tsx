import { CalendarX, Layers, Pin, Repeat, UserRound } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View, type PressableProps } from 'react-native';

import { isBlocked, type Tag } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { taskDueMs } from '@/data/dates';
import type { TaskDoc } from '@/data/types';
import { SelectTick } from '@/features/bulk/components/select-tick';
import { selectionKey, tickedProps, useSelecting, useTicked } from '@/features/bulk/selection';
import { BKS } from '@/features/bulk/strings';
import { fmt } from '@/i18n';
import { holdInputProps, withShift } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';

import { BlockedBadge, Facepile, ProgressRing } from './collab-bits';
import { PRIORITY_META, STATUS_META } from './meta';
import { TagPill } from './tag-pill';
import { CompletionCircle, PendingChip, WaitingMeta } from './task-bits';
import { CS } from '../collab-strings';
import { spokenList } from '../domain/collab-text';
import { dueState, formatDate, formatDateSpoken } from '../domain/dates';
import { repeatIconLabel, repeatOf, repeatsLine, repeatSummary } from '../domain/repeat';
import { taskStrings as T } from '../strings';

import type { PersonView } from '../hooks/use-people-directory';

/**
 * Where a task row's text starts, from the group's left edge: 4 + the 48 leading column. The
 * circle's 24 visual then starts at 16, in line with the group header text, and the inset hairline
 * between rows (design-tokens §7.1) starts here.
 */
export const TASK_ROW_TEXT_INSET = 52;
const GAP_BEFORE_LINE = { width: TASK_ROW_TEXT_INSET };

type TaskRowFrameProps = Pick<
  PressableProps,
  | 'testID'
  | 'onPress'
  | 'onLongPress'
  | 'delayLongPress'
  | 'accessibilityLabel'
  | 'accessibilityHint'
  | 'accessibilityActions'
  | 'onAccessibilityAction'
> & {
  /** The 48 leading column: `CompletionCircle` (with `scaleWithText`) or `LinkedTaskTile`. */
  leading: React.ReactNode;
  /** Linked task that stopped updating (12A.6): the whole row at 60%. */
  dimmed?: boolean;
  /** Title and meta row. */
  children: React.ReactNode;
  /** Replaces the body's `gap-1 py-3 pr-gutter` where it differs (subtasks: one wrapping line). */
  bodyClassName?: string;
  /** Centres the leading column on the row's height (subtasks) instead of the first line. */
  centerLeading?: boolean;
  /** KD-48, while selecting: ticked or not (the row is then a checkbox). Null: not selecting. */
  ticked?: boolean | null;
  /** Leading column at the row's edge, not 4 in (subtasks: `LEADING_COLUMN`, task detail). */
  flush?: boolean;
};

/**
 * Layout of every task row (ux-spec §9.2, audit KD-10.2): one 48 leading column, then the body.
 * The row press (`active:bg-accent`, the Android ripple and, on web, the keyboard focus ring) spans
 * the whole row, the leading column included (KD-35): the pressable runs edge to edge with an empty
 * 48 column at its start, and the leading control sits over that column as its sibling, not inside
 * it (a button in a button is not allowed), so pressing the circle completes the task without
 * opening it, and keeps its own 48 target and label. No fill, margin or separator of its own: it
 * sits in a `GroupItem` (components/row-group) with `inset={TASK_ROW_TEXT_INSET}`.
 * Used by My Tasks and Search (`TaskRow`), List view (board `ListTaskRow`) and the subtasks of a
 * task (`flush`, `centerLeading`, `bodyClassName`).
 */
export function TaskRowFrame({
  leading,
  dimmed,
  bodyClassName,
  centerLeading,
  flush,
  ticked = null,
  children,
  ...pressable
}: TaskRowFrameProps) {
  return (
    <View className={cn('min-h-12', dimmed && 'opacity-60', ticked && 'bg-primary-tint')}>
      {/* The hairline above starts at the text: fill the gap before it, so ticked rows join up. */}
      {ticked ? (
        <View className="absolute -top-px left-0 h-px bg-primary-tint" style={GAP_BEFORE_LINE} />
      ) : null}
      {/* First, so screen readers and Tab reach the circle before the row, as before; z-10 keeps
          it above the row's press area. Android orders screen-reader children by position, left
          edge first, not by tree order: the circle alone would start right of the row and come
          after it. In a row-sized overlay (kept as a view, touches pass through) it ties with the
          row, and the tie goes to the first child further left: the circle. */}
      <View className="absolute inset-0 z-10" pointerEvents="box-none" collapsable={false}>
        <View
          className={cn(
            'absolute top-0 w-12',
            flush ? 'left-0' : 'left-1',
            centerLeading && 'bottom-0 justify-center',
          )}
        >
          {leading}
        </View>
      </View>
      <Pressable
        {...pressable}
        className={cn('min-h-12 flex-row active:bg-accent', !flush && 'pl-1')}
        android_ripple={{ borderless: false }}
        {...tickedProps(ticked)}
      >
        <View className="w-12" />
        <View className={cn('min-h-12 flex-1', bodyClassName ?? 'gap-1 py-3 pr-gutter')}>
          {children}
        </View>
      </Pressable>
    </View>
  );
}

/** Linked task (12A.6): a 24 layers tile in the leading column instead of the circle; not a button. */
export function LinkedTaskTile({ testID }: { testID?: string }) {
  return (
    <View
      testID={testID}
      className="size-12 items-center justify-center"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <View className="size-6 items-center justify-center rounded-badge bg-muted">
        <Icon as={Layers} size="sm" className="text-muted-foreground" />
      </View>
    </View>
  );
}

export type TaskRowProps = {
  task: TaskDoc;
  /** Short ID ("HOME-12"), null while pending. */
  shortId: string | null;
  /** Shown outside a project (My Tasks, Search): colour dot + name. */
  projectName?: string | null;
  statusName?: string | null;
  tags: Tag[];
  pinned?: boolean;
  /** KD-94: finished, and what it waits for (`waitingWords`). */
  waiting?: string | null;
  /** Overrides the circle (a just-completed row lingers checked, 9.2). */
  checked?: boolean;
  /** Search: split the title into bold matches (never colour only). */
  renderTitle?: (title: string) => React.ReactNode;
  nowMs: number;
  /** `range`: with Shift held (while selecting). */
  onOpen(task: TaskDoc, range?: boolean): void;
  onToggle(task: TaskDoc): void;
  /** Right-click: the task's menu (KD-48). */
  onMenu?(task: TaskDoc): void;
  testID?: string;
  circleTestID?: string;
  /** M2: assignees (facepile, "Assigned to …" in the label). */
  assignees?: readonly PersonView[];
  /** M2 Search: task-only project chip with a person icon. */
  projectTaskOnly?: boolean;
  projectChipTestID?: string;
};

/**
 * Task row (ux-spec §9.2): completion circle · title + meta row (ID or Pending, priority, due,
 * checklist progress, tags) · project chip outside a project. One accessible element with a
 * composed label and custom actions (Complete/Reopen, Open); the circle is its own checkbox.
 */
export const TaskRow = React.memo(function TaskRow({
  task,
  shortId,
  projectName,
  statusName,
  tags,
  pinned,
  waiting,
  checked,
  renderTitle,
  nowMs,
  onOpen,
  onToggle,
  onMenu,
  testID,
  circleTestID,
  assignees = [],
  projectTaskOnly,
  projectChipTestID,
}: TaskRowProps) {
  const { selection } = useSelecting();
  const key = selectionKey(task);
  const ticked = useTicked(key);
  const blocked = isBlocked(task);
  const ids = [...new Set(task.assigneeIds ?? [])];
  const doneBy = task.completion?.doneBy ?? {};
  const progress =
    task.completion?.mode === 'all' && ids.length >= 2
      ? { done: ids.filter((id) => id in doneBy).length, total: ids.length }
      : null;
  const done = checked ?? task.statusCategory === 'done';
  const due = taskDueMs(task);
  const hasTime = task.dueHasTime === true;
  const state = dueState(due, nowMs, hasTime, done);
  const checklist = task.checklist ?? [];
  const checklistDone = checklist.filter((i) => i.done).length;
  const shownTags = tags.slice(0, 2);
  const moreTags = tags.length - shownTags.length;
  // M3 (12A.14): the repeat icon with "Every day" where there is no due date (KD-86). Right after a
  // due date from before that, the icon alone; screen readers hear "Repeats weekly".
  const repeating = done ? null : repeatOf(task);
  const repeats = repeating ? repeatIconLabel(repeating) : null;

  const label = [
    task.title,
    shortId ?? T.detail.pendingLabel,
    statusName ?? STATUS_META[task.statusCategory].label,
    due != null
      ? `${fmt(T.date.dueLabel, { value: formatDateSpoken(due, nowMs, hasTime) })}${state === 'overdue' ? `, ${T.detail.overdue.toLowerCase()}` : ''}`
      : null,
    due != null ? repeats : repeating ? repeatsLine(repeating) : null,
    task.priority ? fmt(T.row.priority, { p: PRIORITY_META[task.priority].label }) : null,
    waiting,
    blocked ? CS.blocked.badge : null,
    checklist.length ? fmt(T.row.checklist, { n: checklistDone, m: checklist.length }) : null,
    tags.length ? fmt(T.row.tags, { list: tags.map((t) => t.name).join(', ') }) : null,
    projectName ?? null,
    assignees.length
      ? fmt(CS.assignees.assignedTo, { names: spokenList(assignees.map((a) => a.label)) })
      : null,
    progress ? fmt(CS.assignees.progressLabel, { n: progress.done, m: progress.total }) : null,
    pinned ? T.row.pinned : null,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <TaskRowFrame
      testID={testID}
      ticked={ticked}
      onPress={(e) => (ticked === null ? onOpen(task) : selection?.toggle(key, withShift(e)))}
      {...(selection
        ? holdInputProps({
            onSelect: () => selection.start(key),
            onMenu: () => (ticked === null && onMenu ? onMenu(task) : selection.start(key)),
          })
        : {})}
      accessibilityLabel={label}
      accessibilityHint={ticked === null ? undefined : BKS.rowHint}
      accessibilityActions={
        ticked === null
          ? [
              { name: 'activate', label: T.row.open },
              { name: 'toggle', label: done ? T.row.reopen : T.row.complete },
              ...(selection ? [{ name: 'select', label: BKS.select }] : []),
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
      leading={
        ticked !== null ? (
          <SelectTick column ticked={ticked} testID={TestIds.bulk.tick(task.id)} />
        ) : (
          <CompletionCircle
            testID={circleTestID}
            category={done ? 'done' : task.statusCategory === 'done' ? 'open' : task.statusCategory}
            title={task.title}
            waiting={done ? null : waiting}
            onPress={() => onToggle(task)}
            scaleWithText
          />
        )
      }
    >
      <Text className={cn(done && 'text-muted-foreground line-through')}>
        {renderTitle ? renderTitle(task.title) : task.title}
      </Text>
      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
        {pinned ? <Icon as={Pin} size="sm" className="text-muted-foreground" /> : null}
        {shortId ? (
          <Text
            variant="footnote"
            className="text-muted-foreground"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {shortId}
          </Text>
        ) : (
          <PendingChip />
        )}
        {task.priority ? (
          <Icon
            as={PRIORITY_META[task.priority].icon}
            size="sm"
            className={PRIORITY_META[task.priority].fg}
          />
        ) : null}
        {due != null ? (
          <View className="flex-row items-center gap-1">
            {state === 'overdue' ? (
              <Icon as={CalendarX} size="sm" className="text-destructive" />
            ) : null}
            <Text
              variant="footnote"
              className={cn(
                'text-muted-foreground',
                state === 'overdue' && 'text-destructive',
                state === 'today' && 'text-primary',
              )}
            >
              {formatDate(due, nowMs, hasTime)}
            </Text>
            {repeats ? (
              <View testID={TestIds.repeat.cardIcon} accessibilityLabel={repeats}>
                <Icon as={Repeat} size="sm" className="shrink-0 text-muted-foreground" />
              </View>
            ) : null}
          </View>
        ) : null}
        {due == null && repeating ? (
          <View testID={TestIds.repeat.cardIcon} className="max-w-full flex-row items-center gap-1">
            <Icon as={Repeat} size="sm" className="shrink-0 text-muted-foreground" />
            <Text variant="footnote" className="shrink text-muted-foreground">
              {repeatSummary(repeating)}
            </Text>
          </View>
        ) : null}
        {checklist.length ? (
          <Text
            variant="footnote"
            className="text-muted-foreground"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {`${checklistDone}/${checklist.length}`}
          </Text>
        ) : null}
        {shownTags.map((t, i) => (
          <TagPill key={`${t.name}-${i}`} tag={t} className="py-0.5" />
        ))}
        {moreTags > 0 ? (
          <Text variant="footnote" className="text-muted-foreground">{`+${moreTags}`}</Text>
        ) : null}
        {waiting && !done ? <WaitingMeta words={waiting} /> : null}
        {blocked ? <BlockedBadge compact /> : null}
        {progress ? (
          <View className="flex-row items-center gap-1">
            <ProgressRing
              arcs={Array.from({ length: progress.total }, (_, i) => ({
                done: i < progress.done,
              }))}
              done={false}
              size={16}
            />
            <Text variant="footnote" className="text-muted-foreground">
              {`${progress.done}/${progress.total}`}
            </Text>
          </View>
        ) : null}
        {projectName ? (
          <View testID={projectChipTestID} className="flex-row items-center gap-1">
            {projectTaskOnly ? (
              <Icon as={UserRound} size="sm" scaleWithText className="text-muted-foreground" />
            ) : null}
            <Text variant="footnote" className="text-muted-foreground">
              {projectName}
            </Text>
          </View>
        ) : null}
        {assignees.length ? (
          <View className="ml-auto">
            <Facepile people={assignees} />
          </View>
        ) : null}
      </View>
    </TaskRowFrame>
  );
});
