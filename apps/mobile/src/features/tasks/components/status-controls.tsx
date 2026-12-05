import { ChevronDown } from 'lucide-react-native';
import * as React from 'react';
import { Pressable } from 'react-native';

import type { Column, StatusCategory } from '@karyavali/shared';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc } from '@/data/types';
import { fmt } from '@/i18n';
import { cn } from '@/lib/utils';

import { STATUS_META } from './meta';
import { OptionMenu, type MenuHandle, type MenuSection } from './option-menu';
import { columnsByCategory } from '../domain/task-view';
import { taskStrings as T } from '../strings';

/** Status pill (ux-spec §9.3): type icon + name + chevron, coloured by status type. */
export function StatusPill({
  column,
  onPress,
  disabled,
}: {
  column: Column | null;
  onPress(): void;
  disabled?: boolean;
}) {
  const category: StatusCategory = column?.category ?? 'open';
  const meta = STATUS_META[category];
  const name = column?.name ?? meta.label;
  return (
    <Pressable
      testID={TestIds.task.statusPill}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      className={cn('min-h-12 flex-row items-center gap-1.5 self-start rounded-full px-3', meta.bg)}
      accessibilityRole="button"
      accessibilityLabel={fmt(T.status.label, { name })}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Icon as={meta.icon} size={18} scaleWithText className={meta.fg} />
      <Text variant="callout" className={meta.fg}>
        {name}
      </Text>
      {disabled ? null : <Icon as={ChevronDown} size={16} scaleWithText className={meta.fg} />}
    </Pressable>
  );
}

const CATEGORIES: StatusCategory[] = ['open', 'in_progress', 'done'];

/** T4 Status picker: statuses grouped by type (Not started, In progress, Done), current checked. */
export function StatusMenu({
  ref,
  project,
  currentColumnId,
  onSelect,
}: {
  ref?: React.Ref<MenuHandle>;
  project: ProjectDoc | null;
  currentColumnId: string;
  onSelect(columnId: string): void;
}) {
  const grouped = columnsByCategory(project);
  const sections: MenuSection[] = CATEGORIES.filter((c) => grouped[c].length > 0).map((c) => ({
    title: T.status.categories[c],
    options: grouped[c].map((col) => ({
      key: col.id,
      label: col.name,
      icon: STATUS_META[c].icon,
      iconClassName: STATUS_META[c].fg,
      checked: col.id === currentColumnId,
      testID: TestIds.task.statusOption(col.id),
    })),
  }));
  return (
    <OptionMenu
      ref={ref}
      title={T.status.pickerTitle}
      sections={sections}
      testID={TestIds.task.statusMenu}
      onSelect={(key) => {
        if (key !== currentColumnId) onSelect(key);
      }}
    />
  );
}
