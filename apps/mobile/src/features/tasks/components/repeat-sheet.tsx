import * as React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { presetOf, presetRule, type Recurrence } from '@karyavali/shared';

import { Sheet, SheetView, type SheetRef } from '@/components/ui/sheet';

import { CustomRepeatPage, RepeatPage, type RepeatChoice } from './repeat-pages';
import {
  recurrenceFor,
  repeatFrom,
  repeatTimeZone,
  ruleFromDraft,
  sameSchedule,
  type CustomDraft,
} from '../domain/repeat';
import { m3Strings as M } from '../m3-strings';

export type RepeatSheetOpen = {
  taskId: string;
  /** The repeat, if finishing the task brings a next one (`repeatOf`). */
  current: Recurrence | null;
  /** The due date (local ms), or null when the task has none. A repeat takes it off. */
  dueMs: number | null;
  dueHasTime: boolean;
};

export type RepeatSheetHandle = { present(open: RepeatSheetOpen): void };

/**
 * T21 Repeat and T22 Custom repeat (12A.14), opened by the Repeat row of T3. A choice applies and
 * closes the sheet; "Count from" applies and stays. A repeating task has no due date (KD-86): its
 * schedule counts from the one that is taken off, else from today.
 */
export function RepeatSheet({
  ref,
  onRepeat,
  now = Date.now,
}: {
  ref?: React.Ref<RepeatSheetHandle>;
  /** Set (a Recurrence, which takes the due date off) or stop (null) the repeat. */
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
  const due = repeatFrom(
    open.dueMs == null ? null : { ms: open.dueMs, hasTime: open.dueHasTime },
    current,
    nowMs,
  );

  const apply = (rule: Parameters<typeof recurrenceFor>[0]['rule']) =>
    onRepeat(recurrenceFor({ rule, due, taskId, current, nowMs }));
  const close = () => sheet.current?.dismiss();

  const choose = (choice: RepeatChoice) => {
    if (choice === 'never') {
      if (current) onRepeat(null);
    } else if (current && presetOf(current, due) === choice) {
      // Chosen already: only a due date from before KD-86 is left to take off.
      if (hasDue) onRepeat(sameSchedule(current, due));
    } else apply(presetRule(choice, due, tz, current?.basis ?? 'due'));
    close();
  };
  const chooseBasis = (basis: 'due' | 'completion') => {
    if (!current || current.basis === basis) return;
    const next = sameSchedule(current, due, basis);
    onRepeat(next);
    setOpen((o) => ({ ...o, current: next, dueMs: null, dueHasTime: false }));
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
