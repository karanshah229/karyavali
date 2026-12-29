import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as React from 'react';
import { StyleSheet, Text } from 'react-native';

import { ActionSheet, ControlledSheet } from './action-sheet';

const actions = Array.from({ length: 40 }, (_, i) => ({
  key: `p${i}`,
  label: `Project ${i}`,
  testID: `row-${i}`,
  onPress: jest.fn(),
}));

describe('ActionSheet', () => {
  it('puts the rows in a shrinking scroll view under a fixed title, so long menus scroll', async () => {
    await render(
      <ActionSheet
        open
        onClose={jest.fn()}
        title="Choose a project"
        actions={actions}
        testID="m"
      />,
    );
    const scroll = screen.getByTestId('m-scroll');
    // Every row is inside the scroll view; the title is not.
    expect(within(scroll).getByTestId('row-0')).toBeTruthy();
    expect(within(scroll).getByTestId('row-39')).toBeTruthy();
    expect(within(scroll).queryByText('Choose a project')).toBeNull();
    expect(screen.getByText('Choose a project')).toBeTruthy();
    // It (and the sheet content around it) may shrink below its content height inside the
    // sheet's max height; without this the rows past the screen edge can't be reached.
    expect(StyleSheet.flatten(scroll.props.style)).toMatchObject({ flexShrink: 1 });
    expect(StyleSheet.flatten(screen.getByTestId('m').props.style)).toMatchObject({
      flexShrink: 1,
    });
  });
});

describe('ActionSheet choices (KD-92)', () => {
  it('applies a value at once and runs an action once the sheet is gone', async () => {
    jest.useFakeTimers();
    const pick = jest.fn();
    const open = jest.fn();
    await render(
      <ActionSheet
        open
        onClose={jest.fn()}
        actions={[
          { key: 'list', label: 'List', checked: false, onPress: pick },
          { key: 'settings', label: 'Settings', onPress: open },
        ]}
      />,
    );
    await fireEvent.press(screen.getByText('List'));
    expect(pick).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Settings'));
    expect(open).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(2000));
    expect(open).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});

describe('ActionSheet sections', () => {
  it('separates sections with a line, so choices and actions read as two groups (KD-5)', async () => {
    await render(
      <ActionSheet
        open
        onClose={jest.fn()}
        title="Home setup"
        testID="m"
        sections={[
          {
            title: 'View',
            actions: [{ key: 'board', label: 'Board', checked: true, onPress: jest.fn() }],
          },
          { actions: [{ key: 'settings', label: 'Project settings', onPress: jest.fn() }] },
        ]}
      />,
    );
    expect(screen.queryByTestId('m-divider-0')).toBeNull();
    const divider = screen.getByTestId('m-divider-1');
    expect(within(divider).getByText('Project settings')).toBeTruthy();
    expect(within(divider).queryByText('Board')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Board' })).toBeChecked();
  });
});

describe('ControlledSheet', () => {
  const sheetBox = (label: string) => screen.getByLabelText(label);

  it('with snap points: the sheet takes that height and the content fills it (J19)', async () => {
    await render(
      <ControlledSheet
        open
        onClose={jest.fn()}
        accessibilityLabel="New field"
        snapPoints={['85%']}
        testID="c"
      >
        <Text>Body</Text>
      </ControlledSheet>,
    );
    const box = StyleSheet.flatten(sheetBox('New field').props.style);
    expect(box.height).toBeGreaterThan(0);
    expect(box.maxHeight).toBeUndefined();
    expect(StyleSheet.flatten(screen.getByTestId('c').props.style)).toMatchObject({ flex: 1 });
  });

  it('without snap points: sized to the content, capped and shrinkable so long lists scroll', async () => {
    await render(
      <ControlledSheet open onClose={jest.fn()} accessibilityLabel="Choose people" testID="c">
        <Text>Body</Text>
      </ControlledSheet>,
    );
    const box = StyleSheet.flatten(sheetBox('Choose people').props.style);
    expect(box.maxHeight).toBeGreaterThan(0);
    expect(box.height).toBeUndefined();
    const content = StyleSheet.flatten(screen.getByTestId('c').props.style);
    expect(content).toMatchObject({ flexShrink: 1 });
    expect(content.flex).toBeUndefined();
  });
});
