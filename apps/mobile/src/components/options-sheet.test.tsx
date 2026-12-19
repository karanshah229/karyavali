import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { Chip } from '@/components/ui/chip';
import { TestIds } from '@/constants/test-ids';

import { ChipGroup, ChoiceGroup, OptionsFooter } from './options-sheet';

describe('OptionsSheet parts (KD-10.7)', () => {
  it('reads a single choice as a radio group with the chosen row checked', async () => {
    const onChange = jest.fn();
    await render(
      <ChoiceGroup
        title="Completion"
        choices={[
          { key: 'all', label: 'All', testID: 'c-all' },
          { key: 'done', label: 'Done', testID: 'c-done', accessibilityLabel: 'Only done' },
        ]}
        value="all"
        onChange={onChange}
      />,
    );
    expect(screen.getByText('Completion')).toBeOnTheScreen();
    expect(screen.getByTestId('c-all')).toBeChecked();
    expect(screen.getByTestId('c-done')).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Only done' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('c-done'));
    expect(onChange).toHaveBeenCalledWith('done');
  });

  it('puts multi-choice chips under their section header', async () => {
    await render(
      <ChipGroup title="Priority">
        <Chip label="High" selected />
      </ChipGroup>,
    );
    expect(screen.getByRole('heading', { name: 'Priority' })).toBeOnTheScreen();
    expect(screen.getByLabelText('High')).toBeSelected();
  });

  it('keeps the Filter footer testIDs: Reset, Save filter and Show', async () => {
    const reset = jest.fn();
    const show = jest.fn();
    await render(
      <OptionsFooter
        reset={{ label: 'Reset', onPress: reset }}
        save={{ label: 'Save filter', onPress: jest.fn(), disabled: true }}
        show={{ label: 'Show 3 tasks', onPress: show }}
      />,
    );
    expect(screen.getByTestId(TestIds.savedFilters.save)).toBeDisabled();
    await fireEvent.press(screen.getByTestId(TestIds.filters.reset));
    await fireEvent.press(screen.getByTestId(TestIds.filters.show));
    expect(reset).toHaveBeenCalled();
    expect(show).toHaveBeenCalled();
  });

  it('leaves Save filter out where a place has no saved filters (Search)', async () => {
    await render(
      <OptionsFooter
        reset={{ label: 'Reset', onPress: jest.fn() }}
        show={{ label: 'Done', onPress: jest.fn(), accessibilityLabel: 'Done, close filter' }}
      />,
    );
    expect(screen.queryByTestId(TestIds.savedFilters.save)).toBeNull();
    expect(screen.getByTestId(TestIds.filters.show)).toHaveProp(
      'accessibilityLabel',
      'Done, close filter',
    );
  });
});
