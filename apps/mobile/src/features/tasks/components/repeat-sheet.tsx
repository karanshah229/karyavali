import * as React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { presetRule, type Recurrence } from '@karyavali/shared';

import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';

import { CustomRepeatPage, RepeatPage, type RepeatChoice } from './repeat-pages';
import { dateOnly } from '../domain/dates';
import {
  dueInfoFromLocal,
  recurrenceFor,
  repeatTimeZone,
  ruleFromDraft,
  type CustomDraft,
} from '../domain/repeat';
import { m3Strings as M } from '../m3-strings';

export type RepeatSheetOpen = {
  taskId: string;
  current: Recurrence | null;
  /** The due date (local ms), or null when the task has none. */
  dueMs: number | null;
  dueHasTime: boolean;
};

export type RepeatSheetHandle = { present(open: RepeatSheetOpen): void };

/**
 * T21 Repeat and T22 Custom repeat (12A.14), opened by the Repeat row of T3. A choice applies and
 * closes the sheet; "Count from" applies and stays. A repeat still needs a due date (KD-86 slice 1):
 * without one, `onSetDue` gets today first.
 */
export function RepeatSheet({
  ref,
  onSetDue,
  onRepeat,
  now = Date.now,
}: {
  ref?: React.Ref<RepeatSheetHandle>;
  onSetDue(valueMs: number): void;
  /** Set (a Recurrence) or stop (null) the repeat. */
  onRepeat(recurrence: Recurrence | null): void;
  /** Injected clock for tests. */
  now?: () => number;
}) {
  const sheet = React.useRef<SheetRef>(null);
  const insets = useSafeAreaInsets();
  const [open, setOpen] = React.useState<RepeatSheetOpen>({
    taskId: '',
    current: null,
    dueMs: null,
    dueHasTime: false,
  });
  const [page, setPage] = React.useState<'repeat' | 'custom'>('repeat');

  React.useImperativeHandle(ref, () => ({
    present: (next) => {
      setOpen(next);
      setPage('repeat');
      sheet.current?.present();
    },
  }));

  const nowMs = now();
  const tz = repeatTimeZone();
  const { current, taskId } = open;
  const hasDue = open.dueMs != null;
  const dueMs = open.dueMs ?? dateOnly(nowMs);
  const due = dueInfoFromLocal(dueMs, hasDue && open.dueHasTime);

  const apply = (rule: Parameters<typeof recurrenceFor>[0]['rule']) => {
    if (!hasDue) onSetDue(dueMs);
    const next = recurrenceFor({ rule, due, taskId, current });
    onRepeat(next);
    return next;
  };
  const close = () => sheet.current?.dismiss();

  const choose = (choice: RepeatChoice) => {
    if (choice !== 'never') apply(presetRule(choice, due, tz, current?.basis ?? 'due'));
    else if (current) onRepeat(null);
    close();
  };
  const chooseBasis = (basis: 'due' | 'completion') => {
    if (!current || current.basis === basis) return;
    const next = apply({ ...current, basis });
    setOpen((o) => ({ ...o, current: next, dueMs }));
  };
  const applyCustom = (custom: CustomDraft) => {
    apply(ruleFromDraft(custom, current?.basis ?? 'due', tz));
    close();
  };

  return (
    <Sheet ref={sheet} accessibilityLabel={M.repeat.title}>
      <SheetView className="shrink gap-3 px-4" style={{ paddingBottom: insets.bottom + 12 }}>
        {page === 'repeat' ? (
          <RepeatPage
            due={due}
            hasDue={hasDue}
            tz={tz}
            current={current}
            onDone={close}
            onChoose={choose}
            onBasis={chooseBasis}
            onCustom={() => setPage('custom')}
          />
        ) : (
          <CustomRepeatPage
            due={due}
            tz={tz}
            current={current}
            nowMs={nowMs}
            onBack={() => setPage('repeat')}
            onDone={applyCustom}
          />
        )}
      </SheetView>
    </Sheet>
  );
}
