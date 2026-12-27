import * as Haptics from 'expo-haptics';
import { Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, SectionList, View } from 'react-native';

import type { StatusCategory } from '@karyavali/shared';

import { GroupHeader } from '@/components/group-header';
import { GroupItem, groupPosition } from '@/components/row-group';
import { FAB_CLEARANCE } from '@/components/ui/fab';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
import { BKS, selectionKey, SelectTick, useSelecting, useTicked } from '@/features/bulk/rows';
import { CompletionCircle } from '@/features/tasks/components/task-bits';
import {
  LinkedTaskTile,
  TASK_ROW_TEXT_INSET,
  TaskRowFrame,
} from '@/features/tasks/components/task-row';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { fmt } from '@/i18n';
import { holdInputProps, withShift } from '@/lib/pointer-input';
import { cn } from '@/lib/utils';

import { BS } from '../strings';
import { TaskMeta } from './task-card';

import type { CardAction } from './board-view';
import type { CardInfo } from '../domain/card';

export type ListSectionModel = {
  key: string;
  title: string;
  /** Status sections: type icon and "+ Add task" in that status. */
  category?: StatusCategory;
  columnId?: string;
  tasks: TaskDoc[];
};

type ListViewProps = {
  sections: readonly ListSectionModel[];
  infos: ReadonlyMap<string, CardInfo>;
  collapsed: ReadonlySet<string>;
  canEdit: boolean;
  /**
   * Completion circle per row: editors, or an assigned Viewer on their own task (12.1, F3
   * variant). Defaults to `canEdit`.
   */
  canComplete?: (task: TaskDoc) => boolean;
  header?: React.ReactElement;
  onToggleSection(key: string, collapse: boolean): void;
  onAction(task: TaskDoc, action: CardAction): void;
  onAddTask(columnId: string): void;
};

/**
 * List view (ux-spec J3, §9.2): one section per status (or per group from J4), collapsible; each
 * section is a `GroupHeader` over an inset rounded group of task rows, with "Add task" as the
 * group's last row (design-tokens §7.1). Holding a row starts selecting (KD-48); a right-click
 * opens the same menu as cards (Move to, Move up / down replace drag here).
 */
export function ListView({
  sections,
  infos,
  collapsed,
  canEdit,
  canComplete,
  header,
  onToggleSection,
  onAction,
  onAddTask,
}: ListViewProps) {
  const data = sections.map((s) => ({
    ...s,
    data: collapsed.has(s.key) ? [] : s.tasks,
  }));
  const firstKey = sections[0]?.key;
  const refreshControl = usePullToRefresh();
  const { selecting, selection } = useSelecting();
  // "Add task" is the last row of an open status group (audit F2).
  const hasAddRow = (s: ListSectionModel) => canEdit && !!s.columnId && !collapsed.has(s.key);
  return (
    <SectionList
      refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled"
      testID={TestIds.listView.view}
      sections={data}
      keyExtractor={(t) => t.id}
      stickySectionHeadersEnabled
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: FAB_CLEARANCE }}
      renderSectionHeader={({ section }) => {
        const isCollapsed = collapsed.has(section.key);
        return (
          <GroupHeader
            testID={TestIds.listView.section(section.key)}
            title={section.title}
            count={section.tasks.length}
            first={section.key === firstKey}
            expanded={!isCollapsed}
            onToggle={() => onToggleSection(section.key, !isCollapsed)}
            accessibilityLabel={`${section.title}, ${fmt(BS.filters.count, { n: section.tasks.length })}`}
            accessibilityHint={fmt(isCollapsed ? BS.expand : BS.collapse, {
              section: section.title,
            })}
            action={
              selecting && section.tasks.length > 0
                ? {
                    label: BKS.selectAll,
                    accessibilityLabel: fmt(BKS.selectAllIn, { group: section.title }),
                    testID: TestIds.bulk.selectAllIn(section.key),
                    onPress: () => selection?.add(section.tasks.map(selectionKey)),
                  }
                : null
            }
          />
        );
      }}
      renderSectionFooter={({ section }) =>
        hasAddRow(section) ? (
          <GroupItem
            position={section.data.length > 0 ? 'last' : 'only'}
            inset={TASK_ROW_TEXT_INSET}
          >
            <Pressable
              testID={TestIds.listView.addTask(section.key)}
              onPress={() => section.columnId && onAddTask(section.columnId)}
              // Stays in place, dimmed, so nothing jumps when selecting starts.
              disabled={selecting}
              role="button"
              accessibilityState={{ disabled: selecting }}
              accessibilityLabel={fmt(BS.addTaskLabel, { status: section.title })}
              className={cn(
                'min-h-12 flex-row items-center pl-1 pr-gutter active:bg-accent',
                selecting && 'opacity-40',
              )}
              android_ripple={{ borderless: false }}
            >
              <View className="size-12 items-center justify-center">
                <Icon as={Plus} size="md" scaleWithText className="text-primary" />
              </View>
              <Text className="flex-1 text-primary">{BS.addTask.replace('+ ', '')}</Text>
            </Pressable>
          </GroupItem>
        ) : null
      }
      renderItem={({ item, index, section }) => {
        const info = infos.get(item.id);
        if (!info) return null;
        return (
          <GroupItem
            position={groupPosition(
              index > 0,
              index < section.data.length - 1 || hasAddRow(section),
            )}
            inset={TASK_ROW_TEXT_INSET}
          >
            <ListTaskRow
              task={item}
              info={info}
              canComplete={canComplete ? canComplete(item) : canEdit}
              onAction={onAction}
            />
          </GroupItem>
        );
      }}
    />
  );
}

type TaskRowProps = {
  task: TaskDoc;
  info: CardInfo;
  /** Completion circle and the "Complete" screen-reader action. */
  canComplete: boolean;
  onAction(task: TaskDoc, action: CardAction): void;
};

/**
 * List-view task row (ux-spec §9.2): the shared `TaskRowFrame` with the board's card info: the
 * completion circle (or the Linked task tile), title and the card meta row. While selecting, the
 * circle is a tick mark and the whole row ticks.
 */
export const ListTaskRow = React.memo(function ListTaskRow({
  task,
  info,
  canComplete,
  onAction,
}: TaskRowProps) {
  const done = task.statusCategory === 'done';
  const linked = !!info.linked;
  const ticked = useTicked(selectionKey(task));
  const selecting = ticked !== null;
  const actions = React.useMemo(
    () =>
      selecting
        ? [{ name: 'activate', label: BKS.select }]
        : [
            { name: 'activate', label: BS.card.open },
            { name: 'select', label: BKS.select },
            { name: 'menu', label: BS.card.moveTo },
            ...(canComplete && !linked
              ? [{ name: 'complete', label: done ? BS.card.reopen : BS.card.complete }]
              : []),
          ],
    [canComplete, done, linked, selecting],
  );
  return (
    <TaskRowFrame
      testID={TestIds.listView.row(task.id)}
      dimmed={!!info.linked?.stopped}
      ticked={ticked}
      onPress={(e) => onAction(task, { kind: 'open', ...(withShift(e) ? { range: true } : {}) })}
      {...holdInputProps({
        onSelect: () => onAction(task, { kind: 'select' }),
        onMenu: () => onAction(task, { kind: 'menu' }),
      })}
      accessibilityLabel={info.label}
      accessibilityHint={selecting ? BKS.rowHint : BS.card.hint}
      accessibilityActions={actions}
      onAccessibilityAction={(e) => {
        const name = e.nativeEvent.actionName;
        if (name === 'activate') onAction(task, { kind: 'open' });
        else if (name === 'complete') onAction(task, { kind: 'complete' });
        else if (name === 'select' || name === 'longpress') onAction(task, { kind: 'select' });
        else onAction(task, { kind: 'menu' });
      }}
      leading={
        ticked !== null ? (
          <SelectTick column ticked={ticked} testID={TestIds.bulk.tick(task.id)} />
        ) : linked ? (
          <LinkedTaskTile testID={TestIds.linked.rowTile(task.id)} />
        ) : (
          <CompletionCircle
            testID={TestIds.listView.circle(task.id)}
            category={task.statusCategory}
            title={task.title}
            waiting={info.waiting}
            disabled={!canComplete}
            scaleWithText
            onPress={() => {
              if (!done) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              onAction(task, { kind: 'complete' });
            }}
          />
        )
      }
    >
      <Text className={cn(done && !linked && 'text-muted-foreground line-through')}>
        {task.title}
      </Text>
      <TaskMeta info={info} />
    </TaskRowFrame>
  );
});
