import { Plus } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import type { BoardFilters, TaskDoc } from '@/data';
import { useSelecting } from '@/features/bulk/rows';
import { plural } from '@/i18n';
import { cn } from '@/lib/utils';

import { tableRowLabel, type CellContext, type TableColumn } from '../domain/table';
import { LS } from '../m3-strings';
import {
  FrozenCell,
  RowCells,
  TableFrame,
  useTableLayout,
  type TableRowHandlers,
} from './table-parts';

type Props = TableRowHandlers & {
  tasks: readonly TaskDoc[];
  columns: readonly TableColumn[];
  filters: Pick<BoardFilters, 'sort' | 'direction'>;
  ctx: CellContext;
  /** Owner and Members (custom fields, "+ Add task"). */
  canEdit: boolean;
  /** The other cells and completion: editors, or the people assigned to the task (KD-77). */
  canWork(task: TaskDoc): boolean;
  header?: React.ReactNode;
  onHeaderSort(column: TableColumn | 'task'): void;
  onColumns(): void;
  /** M4 field cells (Owners and Members): open the field's editor (12B.6). */
  onEditField?(task: TaskDoc, fieldId: string): void;
  onAddTask(): void;
};

/**
 * J14 Table view (ux-spec 12A.10): frozen "Task" column (circle + title), the other columns scroll
 * horizontally together with the header, header taps sort (the J4 sort), cells open their pickers
 * for editors. Each row is one screen-reader element with every visible column in its label.
 */
export function TableView({
  tasks,
  columns,
  filters,
  ctx,
  canEdit,
  canWork,
  header,
  onHeaderSort,
  onColumns,
  onOpen,
  onHold,
  onComplete,
  onEdit,
  onEditField,
  onAddTask,
}: Props) {
  const { selecting } = useSelecting();
  const { largeText, rowH } = useTableLayout();
  return (
    <TableFrame
      columns={columns}
      sort={filters}
      fieldDefs={ctx.fieldDefs}
      header={header}
      onHeaderSort={onHeaderSort}
      onColumns={onColumns}
      frozen={tasks.map((t) => (
        <FrozenCell
          key={t.id}
          task={t}
          height={rowH}
          largeText={largeText}
          label={tableRowLabel(t, columns, ctx)}
          canComplete={canWork(t) && t.kind !== 'mirror'}
          canChange={canWork(t)}
          onOpen={onOpen}
          onHold={onHold}
          onComplete={onComplete}
          onEdit={onEdit}
        />
      ))}
      cells={tasks.map((t) => (
        <RowCells
          key={t.id}
          task={t}
          columns={columns}
          ctx={ctx}
          height={rowH}
          largeText={largeText}
          canEdit={canEdit}
          canChange={canWork(t)}
          onOpen={onOpen}
          onHold={onHold}
          onEdit={onEdit}
          onEditField={onEditField}
        />
      ))}
      footer={
        <View className="flex-row items-center gap-3 px-4 py-3">
          <Text testID={TestIds.table.count} variant="footnote" className="text-muted-foreground">
            {plural(tasks.length, { one: LS.table.countOne, other: LS.table.count })}
          </Text>
          {canEdit ? (
            <Pressable
              testID={TestIds.table.addTask}
              onPress={onAddTask}
              disabled={selecting}
              role="button"
              accessibilityLabel={LS.table.addTask.replace('+ ', '')}
              accessibilityState={{ disabled: selecting }}
              className={cn(
                'min-h-12 flex-row items-center gap-1 px-2 active:bg-accent',
                selecting && 'opacity-40',
              )}
            >
              <Icon as={Plus} size="md" className="text-primary" />
              <Text className="text-primary">{LS.table.addTask.replace('+ ', '')}</Text>
            </Pressable>
          ) : null}
        </View>
      }
    />
  );
}
