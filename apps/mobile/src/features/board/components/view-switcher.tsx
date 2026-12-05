import * as Haptics from 'expo-haptics';
import {
  CalendarDays,
  ChevronDown,
  Columns3,
  LayoutList,
  Rows3,
  Table2,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ui/action-sheet';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { LS } from '../m3-strings';

import type { ProjectView } from '../stores/board-prefs';

const MORE_VIEWS: readonly ProjectView[] = ['table', 'calendar', 'swimlanes'];

const VIEW_LABEL: Record<ProjectView, string> = {
  board: LS.views.board,
  list: LS.views.list,
  table: LS.views.table,
  calendar: LS.views.calendar,
  swimlanes: LS.views.swimlanes,
};

const VIEW_ICON: Record<ProjectView, LucideIcon> = {
  board: Columns3,
  list: LayoutList,
  table: Table2,
  calendar: CalendarDays,
  swimlanes: Rows3,
};

const MENU_TEST_ID: Record<ProjectView, string> = {
  board: TestIds.project.viewBoard,
  list: TestIds.project.viewList,
  table: TestIds.views.table,
  calendar: TestIds.views.calendar,
  swimlanes: TestIds.views.swimlanes,
};

/** Compact mode (one menu button): accessibility text sizes or below 360 pt width (12A.9). */
export function isCompactSwitcher(width: number, fontScale: number): boolean {
  return width < 360 || fontScale >= 1.3;
}

/**
 * J3 view switcher (ux-spec 12A.9): "Board · List · More ▾". "More" opens a menu with Table,
 * Calendar and Swimlanes; an active More view shows its name in the third segment ("Table ▾").
 * Narrow widths and large text: one button showing the current view that lists all five.
 */
export function ViewSwitcher({
  value,
  onChange,
  className,
}: {
  value: ProjectView;
  onChange(view: ProjectView): void;
  className?: string;
}) {
  const { width, fontScale } = useWindowDimensions();
  const [menu, setMenu] = React.useState<'more' | 'all' | null>(null);
  const compact = isCompactSwitcher(width, fontScale);
  const moreActive = MORE_VIEWS.includes(value);

  const pick = (view: ProjectView) => {
    if (view === value) return;
    void Haptics.selectionAsync?.();
    onChange(view);
  };

  const menuViews =
    menu === 'all' ? (['board', 'list', ...MORE_VIEWS] as ProjectView[]) : MORE_VIEWS;
  const actions: SheetAction[] = menuViews.map((v) => ({
    key: v,
    label: VIEW_LABEL[v],
    icon: VIEW_ICON[v],
    checked: v === value,
    testID: menu === 'all' ? TestIds.views.menuItem(v) : MENU_TEST_ID[v],
    onPress: () => pick(v),
  }));

  const sheet = (
    <ActionSheet
      open={menu !== null}
      onClose={() => setMenu(null)}
      title={LS.views.label}
      actions={actions}
      testID={TestIds.views.menu}
    />
  );

  if (compact) {
    return (
      <View className={className}>
        <Pressable
          testID={TestIds.views.compact}
          onPress={() => setMenu('all')}
          role="button"
          accessibilityLabel={fmt(LS.views.compactLabel, { view: VIEW_LABEL[value] })}
          className="min-h-12 flex-row items-center gap-2 self-start rounded-lg bg-muted px-3"
        >
          <Icon as={VIEW_ICON[value]} size={18} className="text-foreground" />
          <Text variant="subhead" className="font-semibold">
            {VIEW_LABEL[value]}
          </Text>
          <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
        </Pressable>
        {sheet}
      </View>
    );
  }

  const segment = (
    key: string,
    label: string,
    selected: boolean,
    onPress: () => void,
    testID: string,
    a11y: string,
    chevron = false,
  ) => (
    <Pressable
      key={key}
      testID={testID}
      role="tab"
      accessibilityLabel={a11y}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={cn(
        'min-h-12 flex-1 flex-row items-center justify-center gap-1 rounded-md px-3',
        selected && 'bg-card',
      )}
    >
      <Text
        variant="subhead"
        numberOfLines={1}
        className={cn(
          'text-center',
          selected ? 'font-semibold text-foreground' : 'text-muted-foreground',
        )}
      >
        {label}
      </Text>
      {chevron ? (
        <Icon
          as={ChevronDown}
          size={14}
          className={selected ? 'text-foreground' : 'text-muted-foreground'}
        />
      ) : null}
    </Pressable>
  );

  return (
    <View
      role="tablist"
      accessibilityLabel={LS.views.label}
      className={cn('flex-row rounded-lg bg-muted p-1', className)}
    >
      {segment(
        'board',
        LS.views.board,
        value === 'board',
        () => pick('board'),
        TestIds.project.viewBoard,
        LS.views.board,
      )}
      {segment(
        'list',
        LS.views.list,
        value === 'list',
        () => pick('list'),
        TestIds.project.viewList,
        LS.views.list,
      )}
      {segment(
        'more',
        moreActive ? VIEW_LABEL[value] : LS.views.more,
        moreActive,
        () => setMenu('more'),
        TestIds.views.more,
        moreActive ? fmt(LS.views.moreSelected, { view: VIEW_LABEL[value] }) : LS.views.moreLabel,
        true,
      )}
      {sheet}
    </View>
  );
}
