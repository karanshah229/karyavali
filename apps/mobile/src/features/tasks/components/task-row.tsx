import { CalendarX, Layers, Pin, Repeat, UserRound } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View, type PressableProps } from 'react-native';

import { isBlocked, type Tag } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { taskDueMs } from '@/data/dates';
import type { TaskDoc } from '@/data/types';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { BlockedBadge, Facepile, ProgressRing } from './collab-bits';
import { PRIORITY_META, STATUS_META } from './meta';
import { TagPill } from './tag-pill';
import { CompletionCircle, PendingChip } from './task-bits';
import { CS } from '../collab-strings';
import { spokenList } from '../domain/collab-text';
import { dueState, formatDate, formatDateSpoken } from '../domain/dates';
import { m3Strings as M3 } from '../m3-strings';
import { taskStrings as T } from '../strings';

import type { PersonView } from '../hooks/use-people-directory';

/**
 * Where a task row's text starts, from the group's left edge: 4 + the 48 leading column. The
 * circle's 24 visual then starts at 16, in line with the group header text, and the inset hairline
 * between rows (design-tokens §7.1) starts here.
 */
export const TASK_ROW_TEXT_INSET = 52;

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
};

/**
 * Layout of every task row (ux-spec §9.2, audit KD-10.2): one 48 leading column, then the body,
 * which opens the task (`active:bg-accent` plus the Android ripple). No fill, margin or separator
 * of its own: it sits in a `GroupItem` (components/row-group) with `inset={TASK_ROW_TEXT_INSET}`.
 * Used by My Tasks and Search (`TaskRow`) and by List view (board `ListTaskRow`).
 */
export function TaskRowFrame({ leading, dimmed, children, ...pressable }: TaskRowFrameProps) {
  return (
    <View className={cn('min-h-12 flex-row items-start pl-1', dimmed && 'opacity-60')}>
      {leading}
      <Pressable
        {...pressable}
        className="min-h-12 flex-1 gap-1 py-3 pr-gutter active:bg-accent"
        android_ripple={{ borderless: false }}
        role="button"
      >
        {children}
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
  /** Overrides the circle (a just-completed row lingers checked, 9.2). */
  checked?: boolean;
  /** Search: split the title into bold matches (never colour only). */
  renderTitle?: (title: string) => React.ReactNode;
  nowMs: number;
  onOpen(task: TaskDoc): void;
  onToggle(task: TaskDoc): void;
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
  checked,
  renderTitle,
  nowMs,
  onOpen,
  onToggle,
  testID,
  circleTestID,
  assignees = [],
  projectTaskOnly,
  projectChipTestID,
}: TaskRowProps) {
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
  // M3 (12A.14): repeat icon right after the due date; screen readers hear "Repeats weekly".
  const repeats =
    task.recurrence && !done
      ? fmt(M3.repeat.spokenIcon, { freq: M3.repeat.freqWords[task.recurrence.freq] ?? '' })
      : null;

  const label = [
    task.title,
    shortId ?? T.detail.pendingLabel,
    statusName ?? STATUS_META[task.statusCategory].label,
    due != null
      ? `${fmt(T.date.dueLabel, { value: formatDateSpoken(due, nowMs, hasTime) })}${state === 'overdue' ? `, ${T.detail.overdue.toLowerCase()}` : ''}`
      : null,
    due != null ? repeats : null,
    task.priority ? fmt(T.row.priority, { p: PRIORITY_META[task.priority].label }) : null,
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
      onPress={() => onOpen(task)}
      accessibilityLabel={label}
      accessibilityActions={[
        { name: 'activate', label: T.row.open },
        { name: 'toggle', label: done ? T.row.reopen : T.row.complete },
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'toggle') onToggle(task);
        else onOpen(task);
      }}
      leading={
        <CompletionCircle
          testID={circleTestID}
          category={done ? 'done' : task.statusCategory === 'done' ? 'open' : task.statusCategory}
          title={task.title}
          onPress={() => onToggle(task)}
          scaleWithText
        />
      }
    >
      <Text className={cn(done && 'text-muted-foreground line-through')}>
        {renderTitle ? renderTitle(task.title) : task.title}
      </Text>
      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
        {pinned ? <Icon as={Pin} size={14} className="text-muted-foreground" /> : null}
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
            size={16}
            className={PRIORITY_META[task.priority].fg}
          />
        ) : null}
        {due != null ? (
          <View className="flex-row items-center gap-1">
            {state === 'overdue' ? (
              <Icon as={CalendarX} size={14} className="text-destructive" />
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
                <Icon as={Repeat} size={12} className="text-muted-foreground" />
              </View>
            ) : null}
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
        {blocked ? <BlockedBadge compact /> : null}
        {progress ? (
          <View className="flex-row items-center gap-1">
            <ProgressRing
              arcs={Array.from({ length: progress.total }, (_, i) => ({
                done: i < progress.done,
              }))}
              done={false}
              size={14}
            />
            <Text variant="footnote" className="text-muted-foreground">
              {`${progress.done}/${progress.total}`}
            </Text>
          </View>
        ) : null}
        {projectName ? (
          <View testID={projectChipTestID} className="flex-row items-center gap-1">
            {projectTaskOnly ? (
              <Icon as={UserRound} size={12} scaleWithText className="text-muted-foreground" />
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
