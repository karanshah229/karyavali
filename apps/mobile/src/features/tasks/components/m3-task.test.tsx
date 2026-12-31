/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { buildRecurrence, presetRule } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';
import type { TimeLogDoc } from '@/data/time-logs';
import { AUTOSAVE_MS } from '@/hooks/use-autosave-text';

import { DateSheet, type DateSheetHandle } from './date-sheet';
import { PresencePill, presenceText } from './presence-pill';
import { RepeatSheet, type RepeatSheetHandle } from './repeat-sheet';
import { TimeSpentBody, type TimeSpentBodyProps } from './time-spent-sheet';

jest.mock(
  '@react-native-community/datetimepicker',
  () => require('../__fixtures__/stubs').dateTimePickerStub,
);
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));

const NOW = new Date(2026, 11, 5, 15).getTime(); // Saturday 5 Dec 2026
const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime();

const entry = (over: Partial<TimeLogDoc>): TimeLogDoc => ({
  id: 'l1',
  personId: 'me',
  minutes: 90,
  note: null,
  workDate: '2026-12-05',
  createdAtMs: 1,
  deleted: false,
  pending: false,
  fromCache: false,
  ...over,
});

async function renderTime(over: Partial<TimeSpentBodyProps> = {}) {
  const props: TimeSpentBodyProps = {
    entries: [],
    task: {},
    viewerId: 'me',
    canLog: true,
    person: (id) => ({ name: id === 'amit' ? 'Amit' : 'Karan', avatarUrl: null }),
    errorIds: new Set(),
    onLog: jest.fn(() => 'new1'),
    onEdit: jest.fn(),
    onDelete: jest.fn(),
    onRetry: jest.fn(),
    onDone: jest.fn(),
    now: () => NOW,
    ...over,
  };
  await render(<TimeSpentBody {...props} />);
  return { props };
}

describe('T20 Time spent', () => {
  it('days, hours and minutes log for today (no date field, no quick-add buttons)', async () => {
    const { props } = await renderTime();
    expect(screen.getByTestId(TestIds.timeSpent.log)).toBeDisabled();
    expect(screen.queryByText('Date')).toBeNull();
    expect(screen.queryByText('15m')).toBeNull();
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.daysInput), '1');
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.minutesInput), '30');
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.noteInput), ' Wiring ');
    await fireEvent.press(screen.getByTestId(TestIds.timeSpent.log));
    expect(props.onLog).toHaveBeenCalledWith({
      minutes: 1470,
      workDate: '2026-12-05',
      note: 'Wiring',
    });
    expect(screen.getByTestId(TestIds.timeSpent.daysInput)).toHaveDisplayValue('');
  });

  it('caps hours and minutes and refuses more than 7 days', async () => {
    const { props } = await renderTime();
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.daysInput), '8');
    expect(screen.getByTestId(TestIds.timeSpent.limitError)).toHaveTextContent(
      'Log up to 7 days at a time.',
    );
    expect(screen.getByTestId(TestIds.timeSpent.log)).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.daysInput), '7');
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.minutesInput), '1');
    expect(screen.getByTestId(TestIds.timeSpent.log)).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.daysInput), '');
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.hoursInput), '30');
    expect(screen.getByTestId(TestIds.timeSpent.hoursInput)).toHaveDisplayValue('23');
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.minutesInput), '75');
    expect(screen.getByTestId(TestIds.timeSpent.minutesInput)).toHaveDisplayValue('59');
    await fireEvent.press(screen.getByTestId(TestIds.timeSpent.log));
    expect(props.onLog).toHaveBeenCalledWith({ minutes: 1439, workDate: '2026-12-05', note: null });
  });

  it('shows the total, per-person lines and entries; edits my own entry', async () => {
    const { props } = await renderTime({
      entries: [
        entry({ id: 'l1', personId: 'me', minutes: 180, note: 'Painting', workDate: '2026-12-01' }),
        entry({ id: 'l2', personId: 'amit', minutes: 75, workDate: '2026-12-02' }),
      ],
    });
    expect(screen.getByTestId(TestIds.timeSpent.total)).toHaveTextContent('TOTAL · 4h 15m');
    expect(screen.getByTestId(TestIds.timeSpent.person('me'))).toHaveTextContent('You · 3h');
    expect(screen.getByTestId(TestIds.timeSpent.person('amit'))).toHaveTextContent('Amit · 1h 15m');
    expect(screen.getByTestId(TestIds.timeSpent.entry('l2'))).toHaveTextContent(/Wed 2 Dec/);
    // Someone else's entry has no actions.
    await fireEvent(screen.getByTestId(TestIds.timeSpent.entry('l2')), 'longPress');
    expect(screen.queryByTestId(TestIds.timeSpent.entryEdit)).toBeNull();
    await fireEvent(screen.getByTestId(TestIds.timeSpent.entry('l1')), 'longPress');
    await fireEvent.press(screen.getByTestId(TestIds.timeSpent.entryEdit));
    expect(screen.getByTestId(TestIds.timeSpent.editingBar)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.timeSpent.hoursInput)).toHaveDisplayValue('3');
    await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.minutesInput), '30');
    await fireEvent.press(screen.getByTestId(TestIds.timeSpent.log));
    // Editing keeps the entry's own date.
    expect(props.onEdit).toHaveBeenCalledWith('l1', {
      minutes: 210,
      workDate: '2026-12-01',
      note: 'Painting',
    });
    expect(screen.queryByTestId(TestIds.timeSpent.editingBar)).toBeNull();
  });

  it('an edited entry saves by itself after a pause (D14), with no Save button', async () => {
    jest.useFakeTimers();
    try {
      const { props } = await renderTime({
        entries: [entry({ id: 'l1', personId: 'me', minutes: 60, workDate: '2026-12-01' })],
      });
      await fireEvent(screen.getByTestId(TestIds.timeSpent.entry('l1')), 'longPress');
      await fireEvent.press(screen.getByTestId(TestIds.timeSpent.entryEdit));
      expect(screen.queryByText('Save')).toBeNull();
      expect(screen.getByTestId(TestIds.timeSpent.log)).toHaveTextContent('Done editing');
      await fireEvent.changeText(screen.getByTestId(TestIds.timeSpent.minutesInput), '15');
      expect(props.onEdit).not.toHaveBeenCalled();
      await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
      expect(props.onEdit).toHaveBeenCalledWith('l1', {
        minutes: 75,
        workDate: '2026-12-01',
        note: null,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('is read-only without the right and shows skeletons while loading', async () => {
    await renderTime({ canLog: false, entries: null, task: { timeLoggedMinutes: 30 } });
    expect(screen.queryByTestId(TestIds.timeSpent.log)).toBeNull();
    expect(screen.getByTestId(TestIds.timeSpent.skeleton)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.timeSpent.total)).toHaveTextContent('TOTAL · 30m');
  });

  it('shows a rejected entry with "Try again"', async () => {
    const { props } = await renderTime({
      entries: [entry({ id: 'l9' })],
      errorIds: new Set(['l9']),
    });
    expect(screen.getByTestId(TestIds.timeSpent.error('l9'))).toHaveTextContent(
      /Couldn't save this entry\./,
    );
    await fireEvent.press(screen.getByText('Try again'));
    expect(props.onRetry).toHaveBeenCalledWith('l9');
  });
});

describe('Repeat sheet (T21/T22)', () => {
  const weekly = () => {
    const due = { dueAtMs: Date.UTC(2026, 11, 4, 12), dueHasTime: false, dueDate: '2026-12-04' };
    return buildRecurrence({
      rule: presetRule('weekly', due, 'Asia/Kolkata'),
      due,
      seriesId: 't1',
    });
  };

  async function open(dueMs: number | null, current: ReturnType<typeof buildRecurrence> | null) {
    const onRepeat = jest.fn();
    const ref = React.createRef<RepeatSheetHandle>();
    await render(<RepeatSheet ref={ref} onRepeat={onRepeat} now={() => NOW} />);
    const present = (rec: typeof current) =>
      act(async () =>
        ref.current?.present({ taskId: 't1', current: rec, dueMs, dueHasTime: false }),
      );
    await present(current);
    return { onRepeat, present };
  }

  it('opens on the choices; one sets a weekly repeat from the due date and closes', async () => {
    const { onRepeat } = await open(noon(2026, 11, 4), null); // Friday
    expect(screen.getByTestId(TestIds.repeat.option('never'))).toBeChecked();
    // KD-86: the date goes, its day stays.
    expect(screen.getByTestId(TestIds.repeat.removesDueNote)).toHaveTextContent(
      'Choosing a repeat removes the due date.',
    );
    expect(screen.getByTestId(TestIds.repeat.option('weekly'))).toHaveTextContent(
      'Every week on Friday',
    );
    expect(screen.getByTestId(TestIds.repeat.option('monthly'))).toHaveTextContent(
      'Every month on the 4th',
    );
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('weekly')));
    expect(onRepeat).toHaveBeenCalledTimes(1);
    expect(onRepeat).toHaveBeenCalledWith(
      expect.objectContaining({
        freq: 'weekly',
        byWeekday: ['fri'],
        seriesId: `t1_${NOW.toString(36)}`,
        basis: 'due',
        anchor: expect.objectContaining({ on: '2026-12-04' }),
      }),
    );
    expect(screen.queryByTestId(TestIds.repeat.screen)).toBeNull();
  });

  it('with no due date, counts from today and sets none (KD-86)', async () => {
    const { onRepeat } = await open(null, null);
    expect(screen.queryByTestId(TestIds.repeat.removesDueNote)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('weekly')));
    expect(onRepeat).toHaveBeenCalledTimes(1);
    expect(onRepeat).toHaveBeenCalledWith(
      expect.objectContaining({
        byWeekday: ['sat'],
        anchor: expect.objectContaining({ on: '2026-12-05', time: null }),
      }),
    );
  });

  it('a repeat without a due date keeps its days: checked, renamed by nothing, basis alone', async () => {
    const due = { dueAtMs: Date.UTC(2027, 0, 31, 12), dueHasTime: false, dueDate: '2027-01-31' };
    const rule = presetRule('monthly', due, 'Asia/Kolkata');
    const built = buildRecurrence({ rule, due, seriesId: 't1', withoutDue: true });
    // In February it stands for the 28th, and is still "the 31st".
    const current = { ...built, index: 1, anchor: { ...built.anchor, on: '2027-02-28' } };
    const { onRepeat, present } = await open(null, current);
    expect(screen.getByTestId(TestIds.repeat.option('monthly'))).toBeChecked();
    expect(screen.getByTestId(TestIds.repeat.option('monthly'))).toHaveTextContent(
      'Every month on the 31st',
    );
    // Chosen already: nothing to write.
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('monthly')));
    expect(onRepeat).not.toHaveBeenCalled();
    await present(current);
    await fireEvent.press(screen.getByTestId(TestIds.repeat.basis('completion')));
    expect(onRepeat).toHaveBeenLastCalledWith({ ...current, basis: 'completion' });
  });

  it('the checked choice takes off a due date from before KD-86, once', async () => {
    const { onRepeat } = await open(noon(2026, 11, 11), weekly());
    expect(screen.getByTestId(TestIds.repeat.removesDueNote)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('weekly')));
    expect(onRepeat).toHaveBeenCalledTimes(1);
    expect(onRepeat).toHaveBeenCalledWith(
      expect.objectContaining({
        seriesId: 't1',
        byWeekday: ['fri'],
        anchor: expect.objectContaining({ on: '2026-12-11' }),
      }),
    );
  });

  it('"Never" on a task that does not repeat, and "Done", write nothing', async () => {
    const { onRepeat, present } = await open(null, null);
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('never')));
    await present(null);
    await fireEvent.press(screen.getByTestId(TestIds.repeat.done));
    expect(screen.queryByTestId(TestIds.repeat.screen)).toBeNull();
    expect(onRepeat).not.toHaveBeenCalled();
  });

  it('changes the basis, builds a custom repeat and stops it', async () => {
    const { onRepeat, present } = await open(noon(2026, 11, 4), weekly());
    expect(screen.getByTestId(TestIds.repeat.option('weekly'))).toBeChecked();
    await fireEvent.press(screen.getByTestId(TestIds.repeat.basis('completion')));
    expect(onRepeat).toHaveBeenLastCalledWith(expect.objectContaining({ basis: 'completion' }));
    // The sheet stays open and shows the choice.
    expect(screen.getByTestId(TestIds.repeat.basis('completion'))).toBeChecked();
    // That write took the due date off.
    expect(screen.queryByTestId(TestIds.repeat.removesDueNote)).toBeNull();

    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('custom')));
    expect(screen.getByTestId(TestIds.repeat.customSummary)).toHaveTextContent(
      'Repeats every week on Friday',
    );
    await fireEvent.press(screen.getByTestId(TestIds.repeat.customBack));
    expect(screen.getByTestId(TestIds.repeat.screen)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('custom')));
    await fireEvent.press(screen.getByTestId(`${TestIds.repeat.customInterval}-increase`));
    await fireEvent.press(screen.getByTestId(TestIds.repeat.customWeekday('mon')));
    expect(screen.getByTestId(TestIds.repeat.customSummary)).toHaveTextContent(
      'Repeats every 2 weeks on Monday and Friday',
    );
    await fireEvent.press(screen.getByTestId(TestIds.repeat.customEnd('count')));
    await fireEvent.press(screen.getByTestId(TestIds.repeat.customDone));
    expect(onRepeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        interval: 2,
        byWeekday: ['mon', 'fri'],
        basis: 'completion',
        ends: { type: 'after', on: null, count: 5 },
      }),
    );
    expect(screen.queryByTestId(TestIds.repeat.customScreen)).toBeNull();

    await present(weekly());
    await fireEvent.press(screen.getByTestId(TestIds.repeat.option('never')));
    expect(onRepeat).toHaveBeenLastCalledWith(null);
  });
});

describe('Due date sheet of a task that repeated (T5)', () => {
  it('KD-77: an assignee changes the date but can not remove it, and reads why', async () => {
    const ref = React.createRef<DateSheetHandle>();
    const onApply = jest.fn();
    await render(<DateSheet ref={ref} onApply={onApply} now={() => NOW} />);
    await act(async () =>
      ref.current?.present({
        kind: 'due',
        valueMs: NOW,
        hasTime: false,
        keepDate: true,
      }),
    );
    expect(screen.queryByTestId(TestIds.datePicker.noDate)).toBeNull();
    expect(screen.getByTestId(TestIds.repeat.keepDateNote)).toHaveTextContent(
      'Only Owners and Members can remove this date.',
    );
    await fireEvent.press(screen.getByTestId(TestIds.datePicker.tomorrow));
    expect(onApply).toHaveBeenCalledWith('due', expect.any(Number), false);
  });
});

describe('T3 presence pill', () => {
  it('words the people here', () => {
    expect(presenceText(['Amit']).text).toBe('Amit is here');
    expect(presenceText(['Amit', 'Priya'])).toEqual({
      text: 'Amit and Priya are here',
      label: 'Amit and Priya are viewing this task',
    });
    expect(presenceText(['A', 'B', 'C', 'D']).text).toBe('4 people are here');
  });

  it('shows nothing alone and lists "Here now" on tap', async () => {
    const person = (id: string) => ({ name: id === 'amit' ? 'Amit' : 'Priya', avatarUrl: null });
    const view = await render(<PresencePill people={[]} person={person} />);
    expect(screen.queryByTestId(TestIds.presence.pill)).toBeNull();
    await view.rerender(<PresencePill people={['amit']} person={person} />);
    expect(screen.getByTestId(TestIds.presence.pill)).toHaveProp(
      'accessibilityLabel',
      'Amit is viewing this task',
    );
    await fireEvent.press(screen.getByTestId(TestIds.presence.pill));
    expect(screen.getByTestId(TestIds.presence.person('amit'))).toBeOnTheScreen();
  });
});
