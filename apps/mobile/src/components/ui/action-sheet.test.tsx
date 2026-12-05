import { render, screen, within } from '@testing-library/react-native';
import * as React from 'react';
import { StyleSheet } from 'react-native';

import { ActionSheet } from './action-sheet';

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
