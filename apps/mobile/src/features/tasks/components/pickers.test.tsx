/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { DateSheet, type DateSheetHandle } from './date-sheet';
import { DescriptionEditor } from './description-editor';
import { TagSheet, type TagSheetHandle } from './tag-sheet';
import { useAutosave } from '../hooks/use-autosave';

jest.mock(
  '@react-native-community/datetimepicker',
  () => require('../__fixtures__/stubs').dateTimePickerStub,
);

const NOW = new Date(2026, 10, 29, 15).getTime(); // Sunday
const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime();

describe('DateSheet (T5)', () => {
  it('applies quick options and closes', async () => {
    const onApply = jest.fn();
    const ref = React.createRef<DateSheetHandle>();
    await render(<DateSheet ref={ref} onApply={onApply} now={() => NOW} />);
    await act(async () => ref.current?.present({ kind: 'due', valueMs: null, hasTime: false }));
    await fireEvent.press(screen.getByTestId(TestIds.datePicker.nextWeek));
    expect(onApply).toHaveBeenCalledWith('due', noon(2026, 10, 30), false);
    await act(async () =>
      ref.current?.present({ kind: 'due', valueMs: noon(2026, 10, 30), hasTime: false }),
    );
    await fireEvent.press(screen.getByTestId(TestIds.datePicker.noDate));
    expect(onApply).toHaveBeenLastCalledWith('due', null, false);
  });

  it('adds a time (9:00 by default) and applies it with Done', async () => {
    const onApply = jest.fn();
    const ref = React.createRef<DateSheetHandle>();
    await render(<DateSheet ref={ref} onApply={onApply} now={() => NOW} />);
    await act(async () =>
      ref.current?.present({ kind: 'due', valueMs: noon(2026, 11, 4), hasTime: false }),
    );
    expect(screen.queryByTestId(TestIds.datePicker.time)).toBeNull();
    await fireEvent(screen.getByTestId(TestIds.datePicker.timeToggle), 'checkedChange', true);
    await fireEvent.press(screen.getByTestId(TestIds.datePicker.done));
    expect(onApply).toHaveBeenCalledWith('due', new Date(2026, 11, 4, 9).getTime(), true);
  });

  it('warns when the start date is after the due date', async () => {
    const ref = React.createRef<DateSheetHandle>();
    await render(<DateSheet ref={ref} onApply={jest.fn()} now={() => NOW} />);
    await act(async () =>
      ref.current?.present({
        kind: 'start',
        valueMs: noon(2026, 11, 9),
        hasTime: false,
        otherMs: noon(2026, 11, 4),
      }),
    );
    expect(screen.getByTestId(TestIds.datePicker.startAfterDue)).toHaveTextContent(
      'Start date is after the due date.',
    );
  });
});

describe('TagSheet (T7)', () => {
  const tags = { t1: { name: 'Errands', color: 'blue' }, t2: { name: 'Urgent', color: 'red' } };

  it('toggles tags and applies on Done', async () => {
    const onApply = jest.fn();
    const ref = React.createRef<TagSheetHandle>();
    await render(
      <TagSheet ref={ref} tags={tags} canCreate onCreate={jest.fn()} onApply={onApply} />,
    );
    await act(async () => ref.current?.present(['t1']));
    expect(screen.getByTestId(TestIds.tagPicker.row('t1'))).toBeChecked();
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.row('t2')));
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.done));
    expect(onApply).toHaveBeenCalledWith(['t1', 't2']);
  });

  it('does not write when nothing changed', async () => {
    const onApply = jest.fn();
    const ref = React.createRef<TagSheetHandle>();
    await render(
      <TagSheet ref={ref} tags={tags} canCreate onCreate={jest.fn()} onApply={onApply} />,
    );
    await act(async () => ref.current?.present(['t1']));
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.done));
    expect(onApply).not.toHaveBeenCalled();
  });

  it('filters by the typed text and offers Create with the next unused colour', async () => {
    const onCreate = jest.fn(() => 'new1');
    const onApply = jest.fn();
    const ref = React.createRef<TagSheetHandle>();
    await render(
      <TagSheet ref={ref} tags={tags} canCreate onCreate={onCreate} onApply={onApply} />,
    );
    await act(async () => ref.current?.present([]));
    await fireEvent.changeText(screen.getByTestId(TestIds.tagPicker.search), 'err');
    expect(screen.queryByTestId(TestIds.tagPicker.row('t2'))).toBeNull();
    expect(screen.getByText('Create "err"')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId(TestIds.tagPicker.search), 'errands');
    expect(screen.queryByTestId(TestIds.tagPicker.create)).toBeNull();
    await fireEvent.changeText(screen.getByTestId(TestIds.tagPicker.search), 'Garden');
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.create));
    expect(onCreate).toHaveBeenCalledWith('Garden', 'gray');
    await fireEvent.press(screen.getByTestId(TestIds.tagPicker.done));
    expect(onApply).toHaveBeenCalledWith(['new1']);
  });

  it('for several tasks: a tag on some of them stays as it is unless tapped (KD-60)', async () => {
    const onApplySeveral = jest.fn();
    const ref = React.createRef<TagSheetHandle>();
    const three = { ...tags, t3: { name: 'Home', color: 'green' } };
    await render(
      <TagSheet
        ref={ref}
        tags={three}
        canCreate
        onCreate={jest.fn()}
        onApply={jest.fn()}
        onApplySeveral={onApplySeveral}
      />,
    );
    const several = {
      counts: new Map([
        ['t1', 2],
        ['t2', 3],
      ]),
      total: 3,
      label: (n: number) => `On ${n} of 3 tasks`,
    };
    const open = () => act(async () => ref.current?.presentSeveral(several));
    const row = (id: string) => screen.getByTestId(TestIds.tagPicker.row(id));
    const done = () => fireEvent.press(screen.getByTestId(TestIds.tagPicker.done));
    await open();
    expect(row('t1')).toBePartiallyChecked();
    expect(row('t2')).toBeChecked();
    expect(screen.getByText('On 2 of 3 tasks')).toBeOnTheScreen();
    await done();
    expect(onApplySeveral).not.toHaveBeenCalled();

    await open();
    await fireEvent.press(row('t1'));
    expect(row('t1')).toBeChecked();
    await fireEvent.press(row('t2'));
    await fireEvent.press(row('t3'));
    await done();
    expect(onApplySeveral).toHaveBeenLastCalledWith({ add: ['t1', 't3'], remove: ['t2'] });

    await open();
    await fireEvent.press(row('t1'));
    await fireEvent.press(row('t1'));
    await done();
    expect(onApplySeveral).toHaveBeenLastCalledWith({ add: [], remove: ['t1'] });
    await open();
    for (let i = 0; i < 3; i++) await fireEvent.press(row('t1'));
    expect(row('t1')).toBePartiallyChecked();
  });

  it('hides Create for non-owners', async () => {
    const ref = React.createRef<TagSheetHandle>();
    await render(
      <TagSheet ref={ref} tags={{}} canCreate={false} onCreate={jest.fn()} onApply={jest.fn()} />,
    );
    await act(async () => ref.current?.present([]));
    expect(screen.getByText('Only the project owner can create tags.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId(TestIds.tagPicker.search), 'x');
    expect(screen.queryByTestId(TestIds.tagPicker.create)).toBeNull();
  });
});

describe('useAutosave (§14.5)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('saves after a 1 s pause, once per change, and on flush', async () => {
    const save = jest.fn();
    const { result } = await renderHook(() => useAutosave('a', save));
    await act(async () => result.current.change('ab'));
    await act(async () => result.current.change('abc'));
    expect(save).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('abc');
    await act(async () => result.current.change('abc'));
    await act(async () => result.current.flush());
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => result.current.change('x'));
    await act(async () => result.current.cancel());
    await act(async () => result.current.flush());
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('DescriptionEditor (T9)', () => {
  it('renders markdown, edits in place and saves on blur', async () => {
    const onSave = jest.fn();
    await render(<DescriptionEditor value={'# Plan\n- **milk**'} onSave={onSave} />);
    expect(screen.getByText('Plan')).toBeOnTheScreen();
    expect(screen.getByText('milk')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.task.description));
    const input = screen.getByTestId(TestIds.task.descriptionInput);
    await fireEvent.changeText(input, 'New notes');
    await fireEvent(input, 'blur');
    expect(onSave).toHaveBeenCalledWith('New notes');
  });

  it('shows the placeholder when empty', async () => {
    await render(<DescriptionEditor value="" onSave={jest.fn()} />);
    expect(screen.getByText('Add notes')).toBeOnTheScreen();
  });
});
