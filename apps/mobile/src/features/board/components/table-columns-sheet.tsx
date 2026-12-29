import * as React from 'react';
import { ScrollView } from 'react-native';

import type { FieldDef } from '@karyavali/shared';

import { ListRow, ListSection } from '@/components/list-row';
import { ControlledSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { SheetFooter, SheetHeader } from '@/components/ui/sheet-header';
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
 * fixed ("Task" is always first). Changes apply at once, so the header ends in "Done"; "Reset"
 * (footer) goes back to the defaults. Saved per project, on this device.
 */
export function TableColumnsSheet({
  open,
  columns,
  onChange,
  onReset,
  onClose,
  fieldDefs,
  builtIns = TABLE_COLUMNS,
}: {
  open: boolean;
  /** M4: field columns, off by default, after the built-ins in J18 order (12B.6). */
  fieldDefs?: Record<string, FieldDef<unknown>> | null;
  /** KD-68: My Tasks has a Project column too. */
  builtIns?: readonly TableColumn[];
  columns: readonly TableColumn[];
  onChange(columns: TableColumn[]): void;
  onReset(): void;
  onClose(): void;
}) {
  return (
    <ControlledSheet
      open={open}
      onClose={onClose}
      accessibilityLabel={LS.table.columns}
      testID={TestIds.table.columnsSheet}
    >
      <SheetHeader
        title={LS.table.columns}
        action={{ label: LS.table.done, onPress: onClose, testID: TestIds.table.columnsDone }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
        <ListSection className="mx-4">
          {/* "Task" is always shown: a plain row, not a switch. */}
          <ListRow title={LS.table.task} className="opacity-60" />
          {[...builtIns, ...fieldColumns(fieldDefs)].map((c) => (
            <ListRow
              key={c}
              testID={TestIds.table.columnsToggle(c)}
              title={columnTitle(c, fieldDefs)}
              switch={{
                checked: columns.includes(c),
                onCheckedChange: (v) => onChange(toggleColumn(columns, c, v, fieldDefs, builtIns)),
              }}
            />
          ))}
        </ListSection>
      </ScrollView>
      <SheetFooter>
        <Button variant="outline" testID={TestIds.table.columnsReset} onPress={onReset}>
          <Text>{LS.table.reset}</Text>
        </Button>
      </SheetFooter>
    </ControlledSheet>
  );
}
