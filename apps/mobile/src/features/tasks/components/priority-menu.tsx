import { Minus } from 'lucide-react-native';
import * as React from 'react';

import type { Priority } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';

import { PRIORITY_META } from './meta';
import { OptionMenu, type MenuHandle } from './option-menu';
import { PRIORITY_ORDER } from '../domain/task-view';
import { taskStrings as T } from '../strings';

/** T6 Priority picker: Urgent, High, Medium, Low, None; current checked. */
export function PriorityMenu({
  ref,
  value,
  onSelect,
}: {
  ref?: React.Ref<MenuHandle>;
  /** `undefined`: nothing ticked (several tasks with different ones). */
  value: Priority | null | undefined;
  onSelect(priority: Priority | null): void;
}) {
  const options = [
    ...PRIORITY_ORDER.map((p) => ({
      key: p,
      label: PRIORITY_META[p].label,
      icon: PRIORITY_META[p].icon,
      iconClassName: PRIORITY_META[p].fg,
      checked: value === p,
      testID: TestIds.task.priorityOption(p),
    })),
    {
      key: 'none',
      label: T.priority.none,
      icon: Minus,
      iconClassName: 'text-muted-foreground',
      checked: value === null,
      testID: TestIds.task.priorityOption('none'),
    },
  ];
  return (
    <OptionMenu
      ref={ref}
      title={T.priority.pickerTitle}
      sections={[{ options }]}
      testID={TestIds.task.priorityMenu}
      onSelect={(key) => {
        const next = key === 'none' ? null : (key as Priority);
        if (next !== value) onSelect(next);
      }}
    />
  );
}
