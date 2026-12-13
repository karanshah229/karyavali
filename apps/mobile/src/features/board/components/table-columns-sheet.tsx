import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { FieldDef } from '@karyavali/shared';

import { ControlledSheet } from '@/components/ui/action-sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';

import {
  columnTitle,
  fieldColumns,
  TABLE_COLUMNS,
  toggleColumn,
  type TableColumn,
} from '../domain/table';
import { LS } from '../m3-strings';

/**
 * J17 Columns (ux-spec 12A.10, decisions-log 2026-12-05): show or hide each column; the order is
 * fixed ("Task" is always first). "Reset" goes back to the defaults. Saved per project, on this
 * device.
 */
export function TableColumnsSheet({
  open,
  columns,
  onChange,
  onReset,
  onClose,
  fieldDefs,
}: {
  open: boolean;
  /** M4: field columns, off by default, after the built-ins in J18 order (12B.6). */
  fieldDefs?: Record<string, FieldDef<unknown>> | null;
  columns: readonly TableColumn[];
  onChange(columns: TableColumn[]): void;
  onReset(): void;
  onClose(): void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={LS.table.columns}
      testID={TestIds.table.columnsSheet}
    >
      <View className="min-h-12 flex-row items-center px-2">
        <Pressable
          testID={TestIds.table.columnsReset}
          onPress={onReset}
          role="button"
          accessibilityLabel={LS.table.reset}
          className="min-h-12 min-w-16 justify-center px-2"
        >
          <Text className="text-primary">{LS.table.reset}</Text>
        </Pressable>
        <Text variant="headline" role="heading" className="flex-1 text-center">
          {LS.table.columns}
        </Text>
        <Pressable
          testID={TestIds.table.columnsDone}
          onPress={onClose}
          role="button"
          accessibilityLabel={LS.table.done}
          className="min-h-12 min-w-16 items-end justify-center px-2"
        >
          <Text className="font-semibold text-primary">{LS.table.done}</Text>
        </Pressable>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
      >
        <View className="mx-4 min-h-12 flex-row items-center border-b border-border opacity-60">
          <Text className="flex-1">{LS.table.task}</Text>
        </View>
        {[...TABLE_COLUMNS, ...fieldColumns(fieldDefs)].map((c: TableColumn) => {
          const on = columns.includes(c);
          return (
            <View key={c} className="mx-4 min-h-12 flex-row items-center border-b border-border">
              <Text className="flex-1">{columnTitle(c, fieldDefs)}</Text>
              <Switch
                testID={TestIds.table.columnsToggle(c)}
                checked={on}
                onCheckedChange={(v) => onChange(toggleColumn(columns, c, v, fieldDefs))}
                accessibilityLabel={columnTitle(c, fieldDefs)}
              />
            </View>
          );
        })}
      </ScrollView>
    </ControlledSheet>
  );
}
