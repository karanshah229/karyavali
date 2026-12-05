import * as Haptics from 'expo-haptics';
import { ChevronDown, ChevronRight, Layers, Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, SectionList, View } from 'react-native';

import type { StatusCategory } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { BS } from '../strings';
import { STATUS_CLASS, STATUS_ICON, StatusIcon } from './meta-icons';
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
 * List view (ux-spec J3, §9.2): one section per status (or per group from J4), collapsible;
 * rows with a completion circle. Long-press opens the same menu as cards (Move to…, Move up /
 * down replace drag here).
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
  return (
    <SectionList
      testID={TestIds.listView.view}
      sections={data}
      keyExtractor={(t) => t.id}
      stickySectionHeadersEnabled
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: 112 }}
      renderSectionHeader={({ section }) => {
        const isCollapsed = collapsed.has(section.key);
        const label = fmt(isCollapsed ? BS.expand : BS.collapse, { section: section.title });
        return (
          <Pressable
            testID={TestIds.listView.section(section.key)}
            onPress={() => onToggleSection(section.key, !isCollapsed)}
            role="button"
            accessibilityLabel={`${section.title}, ${fmt(BS.filters.count, { n: section.tasks.length })}`}
            accessibilityHint={label}
            accessibilityState={{ expanded: !isCollapsed }}
            className="min-h-12 flex-row items-center gap-2 bg-background px-4"
          >
            {section.category ? <StatusIcon category={section.category} size={16} /> : null}
            <Text variant="section" role="heading" className="flex-1">
              {section.title} · {section.tasks.length}
            </Text>
            <Icon
              as={isCollapsed ? ChevronRight : ChevronDown}
              size={18}
              className="text-muted-foreground"
            />
          </Pressable>
        );
      }}
      renderSectionFooter={({ section }) =>
        canEdit && section.columnId && !collapsed.has(section.key) ? (
          <Pressable
            testID={TestIds.listView.addTask(section.key)}
            onPress={() => section.columnId && onAddTask(section.columnId)}
            role="button"
            accessibilityLabel={fmt(BS.addTaskLabel, { status: section.title })}
            className="mx-4 mb-2 min-h-12 flex-row items-center gap-2 px-2 active:bg-accent"
          >
            <Icon as={Plus} size={18} scaleWithText className="text-primary" />
            <Text className="flex-1 text-primary">{BS.addTask.replace('+ ', '')}</Text>
          </Pressable>
        ) : null
      }
      renderItem={({ item }) => {
        const info = infos.get(item.id);
        if (!info) return null;
        return (
          <TaskRow
            task={item}
            info={info}
            canComplete={canComplete ? canComplete(item) : canEdit}
            onAction={onAction}
          />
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

/** Task row (ux-spec §9.2): completion circle (44 pt target), title, meta row. No chevron. */
export const TaskRow = React.memo(function TaskRow({
  task,
  info,
  canComplete,
  onAction,
}: TaskRowProps) {
  const done = task.statusCategory === 'done';
  const linked = !!info.linked;
  const actions = React.useMemo(
    () => [
      { name: 'activate', label: BS.card.open },
      { name: 'menu', label: BS.card.moveTo },
      ...(canComplete && !linked
        ? [{ name: 'complete', label: done ? BS.card.reopen : BS.card.complete }]
        : []),
    ],
    [canComplete, done, linked],
  );
  return (
    <View
      className={cn(
        'mx-4 flex-row items-start gap-1 border-b border-border bg-card px-1 py-1',
        info.linked?.stopped && 'opacity-60',
      )}
    >
      {linked ? (
        // 12A.6: a 24 pt layers tile replaces the completion circle and is not a button.
        <View
          testID={TestIds.linked.rowTile(task.id)}
          className="size-12 items-center justify-center"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <View className="size-6 items-center justify-center rounded-md bg-muted">
            <Icon as={Layers} size={16} className="text-muted-foreground" />
          </View>
        </View>
      ) : (
        <Pressable
          testID={TestIds.listView.circle(task.id)}
          disabled={!canComplete}
          onPress={() => {
            if (!done) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            onAction(task, { kind: 'complete' });
          }}
          role="checkbox"
          accessibilityLabel={fmt(done ? BS.reopenLabel : BS.completeLabel, { title: task.title })}
          accessibilityState={{ checked: done, disabled: !canComplete }}
          className="size-12 items-center justify-center"
        >
          <Icon
            as={STATUS_ICON[task.statusCategory]}
            size={24}
            scaleWithText
            className={STATUS_CLASS[task.statusCategory]}
          />
        </Pressable>
      )}
      <Pressable
        testID={TestIds.listView.row(task.id)}
        onPress={() => onAction(task, { kind: 'open' })}
        onLongPress={() => onAction(task, { kind: 'menu' })}
        delayLongPress={300}
        role="button"
        accessibilityLabel={info.label}
        accessibilityHint={BS.card.hint}
        accessibilityActions={actions}
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName;
          if (name === 'activate') onAction(task, { kind: 'open' });
          else if (name === 'complete') onAction(task, { kind: 'complete' });
          else onAction(task, { kind: 'menu' });
        }}
        className="min-h-12 flex-1 gap-1 py-2 pr-3 active:opacity-70"
      >
        <Text className={cn(done && !linked && 'text-muted-foreground line-through')}>
          {task.title}
        </Text>
        <TaskMeta info={info} />
      </Pressable>
    </View>
  );
});
