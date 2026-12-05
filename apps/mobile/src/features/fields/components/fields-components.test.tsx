import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import type { FieldDef, FieldFilterCriterion } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { FieldFilterControl, toggleOptionCriterion } from './field-filter-control';
import { filterOptions } from './field-options-sheet';
import { TaskFieldRows } from './task-field-rows';
import { setFieldValue } from '../data/fields';

jest.mock('../data/fields', () => ({ setFieldValue: jest.fn() }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@/features/tasks/components/date-sheet', () => ({ DateSheet: () => null }));

const defs: Record<string, FieldDef<null>> = {
  cost: {
    name: 'Cost',
    type: 'number',
    options: [],
    order: 'a0',
    createdAt: null,
    deletedAt: null,
  },
  paid: { name: 'Paid', type: 'yesno', options: [], order: 'a1', createdAt: null, deletedAt: null },
  room: {
    name: 'Room',
    type: 'select',
    options: [{ id: 'k', name: 'Kitchen' }],
    order: 'a2',
    createdAt: null,
    deletedAt: null,
  },
};

describe('TaskFieldRows (T3, 12B.5)', () => {
  beforeEach(() => jest.mocked(setFieldValue).mockClear());

  it('shows every field in J18 order, empty ones as "Add" for editors', async () => {
    const project = makeProject({ fieldDefs: defs as never });
    await render(
      <TaskFieldRows project={project} task={makeTask({ fields: { cost: 1250.5 } })} editable />,
    );
    expect(screen.getByTestId(TestIds.taskFields.row('cost'))).toBeTruthy();
    expect(screen.getByText('Add')).toBeTruthy();
    expect(
      screen.getByTestId(TestIds.taskFields.switch('paid'), { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('reads only for Viewers: "None" and the words Yes / No', async () => {
    const project = makeProject({ fieldDefs: defs as never });
    await render(
      <TaskFieldRows
        project={project}
        task={makeTask({ fields: { paid: true } })}
        editable={false}
      />,
    );
    expect(screen.getByText('Yes')).toBeTruthy();
    expect(screen.getAllByText('None').length).toBe(2);
    expect(screen.queryByTestId(TestIds.taskFields.switch('paid'))).toBeNull();
  });

  it('toggles Yes or no from the whole row', async () => {
    const project = makeProject({ fieldDefs: defs as never });
    const task = makeTask({ fields: {} });
    await render(<TaskFieldRows project={project} task={task} editable />);
    await fireEvent.press(screen.getByTestId(TestIds.taskFields.row('paid')));
    expect(setFieldValue).toHaveBeenCalledWith(project, task, 'paid', true);
  });

  it('edits a number in place and restores it on a bad value', async () => {
    const project = makeProject({ fieldDefs: defs as never });
    const task = makeTask({ fields: { cost: 10 } });
    await render(<TaskFieldRows project={project} task={task} editable />);
    await fireEvent.press(screen.getByTestId(TestIds.taskFields.row('cost')));
    const input = screen.getByTestId(TestIds.taskFields.input('cost'));
    await fireEvent.changeText(input, 'ten');
    await fireEvent(input, 'blur');
    expect(setFieldValue).not.toHaveBeenCalled();
    expect(screen.getByTestId(TestIds.taskFields.error('cost'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.taskFields.row('cost')));
    const again = screen.getByTestId(TestIds.taskFields.input('cost'));
    await fireEvent.changeText(again, '12.5');
    await fireEvent(again, 'blur');
    expect(setFieldValue).toHaveBeenCalledWith(project, task, 'cost', 12.5);
  });

  it('never shows rows on a Linked task', async () => {
    const project = makeProject({ fieldDefs: defs as never });
    await render(<TaskFieldRows project={project} task={makeTask({ kind: 'mirror' })} editable />);
    expect(screen.queryByTestId(TestIds.taskFields.row('cost'))).toBeNull();
  });
});

describe('J4 field filters', () => {
  it('toggles option chips and Empty into one criterion', async () => {
    let c: FieldFilterCriterion | null = toggleOptionCriterion(null, 'k');
    expect(c).toEqual({ kind: 'options', optionIds: ['k'] });
    c = toggleOptionCriterion(c, null);
    expect(c).toEqual({ kind: 'options', optionIds: ['k'], empty: true });
    c = toggleOptionCriterion(toggleOptionCriterion(c, 'k'), null);
    expect(c).toBeNull();
  });

  it('offers single choices for Number fields', async () => {
    const onChange = jest.fn();
    await render(
      <FieldFilterControl
        fieldId="cost"
        def={defs.cost as FieldDef<unknown>}
        value={null}
        onChange={onChange}
      />,
    );
    await fireEvent.press(screen.getByTestId(TestIds.fieldFilters.value('cost', 'has-value')));
    expect(onChange).toHaveBeenCalledWith({ kind: 'presence', has: true });
  });

  it('searches T23 options ignoring accents', async () => {
    expect(filterOptions([{ name: 'Café' }, { name: 'Bath' }], 'cafe')).toEqual([{ name: 'Café' }]);
  });
});
