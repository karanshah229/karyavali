import * as React from 'react';

import { fieldOptions, liveFieldDef } from '@karyavali/shared';

import { ActionSheet } from '@/components/ui/action-sheet';
import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc, TaskDoc } from '@/data/types';
import { DateSheet, type DateSheetHandle } from '@/features/tasks/components/date-sheet';

import { FieldOptionsSheet } from './field-options-sheet';
import { setFieldValue } from '../data/fields';
import { msToYmd, ymdToMs } from '../domain/field-format';
import { FS } from '../strings';

/** Select fields with this many options or fewer use a menu; more open T23 (12B.5). */
export const MENU_MAX_OPTIONS = 8;

type Target = { task: TaskDoc; fieldId: string; mode: 'menu' | 'sheet' | 'yesno' };

/**
 * Value pickers shared by T3 and the Table (12B.5, 12B.6): Select → menu ("None" then the
 * options) or T23; Date → T5 field variant; Yes or no (Table only) → menu "Yes" · "No", so a
 * tap never flips it by accident. Text and Number edit inline in T3.
 */
export function useFieldPickers(project: Pick<ProjectDoc, 'id' | 'fieldDefs'> | null) {
  const [target, setTarget] = React.useState<Target | null>(null);
  const [dateTarget, setDateTarget] = React.useState<{ task: TaskDoc; fieldId: string } | null>(
    null,
  );
  const dateSheet = React.useRef<DateSheetHandle>(null);

  const open = React.useCallback(
    (task: TaskDoc, fieldId: string) => {
      const def = liveFieldDef(project?.fieldDefs, fieldId);
      if (!def || !project) return;
      if (def.type === 'select')
        setTarget({
          task,
          fieldId,
          mode: fieldOptions(def).length <= MENU_MAX_OPTIONS ? 'menu' : 'sheet',
        });
      else if (def.type === 'yesno') setTarget({ task, fieldId, mode: 'yesno' });
      else if (def.type === 'date') {
        const v = task.fields?.[fieldId];
        setDateTarget({ task, fieldId });
        dateSheet.current?.present({
          kind: 'start',
          valueMs: typeof v === 'string' ? ymdToMs(v) : null,
          hasTime: false,
          field: { title: def.name },
        });
      }
    },
    [project],
  );

  const def = target ? liveFieldDef(project?.fieldDefs, target.fieldId) : null;
  const current = target ? (target.task.fields?.[target.fieldId] ?? null) : null;
  const write = (value: string | boolean | null) => {
    if (!project || !target) return;
    setFieldValue(project, target.task, target.fieldId, value);
  };

  const element = (
    <>
      <ActionSheet
        open={!!target && target.mode !== 'sheet' && !!def}
        onClose={() => setTarget(null)}
        title={def?.name}
        testID={target ? TestIds.taskFields.menu(target.fieldId) : undefined}
        actions={
          !target || !def
            ? []
            : target.mode === 'yesno'
              ? [true, false].map((v) => ({
                  key: String(v),
                  label: v ? FS.task.yes : FS.task.no,
                  checked: (current === true) === v,
                  testID: TestIds.taskFields.option(target.fieldId, v ? 'yes' : 'no'),
                  onPress: () => write(v),
                }))
              : [
                  {
                    key: 'none',
                    label: FS.task.none,
                    checked: current === null,
                    testID: TestIds.taskFields.option(target.fieldId, 'none'),
                    onPress: () => write(null),
                  },
                  ...fieldOptions(def).map((o) => ({
                    key: o.id,
                    label: o.name,
                    checked: current === o.id,
                    testID: TestIds.taskFields.option(target.fieldId, o.id),
                    onPress: () => write(o.id),
                  })),
                ]
        }
      />
      <FieldOptionsSheet
        open={!!target && target.mode === 'sheet' && !!def}
        name={def?.name ?? ''}
        def={def}
        value={typeof current === 'string' ? current : null}
        onPick={(id) => write(id)}
        onClose={() => setTarget(null)}
      />
      <DateSheet
        ref={dateSheet}
        onApply={(_kind, valueMs) => {
          if (!project || !dateTarget) return;
          setFieldValue(
            project,
            dateTarget.task,
            dateTarget.fieldId,
            valueMs == null ? null : msToYmd(valueMs),
          );
        }}
      />
    </>
  );

  return { open, element };
}
