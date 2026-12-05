import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Pressable, Text } from 'react-native';

import { segmentFillsByContent } from './segmented-control';
import { Switch } from './switch';

describe('Switch', () => {
  it('inside a switch row: a plain picture, not a second control (P7 "on" controls)', async () => {
    const onRow = jest.fn();
    await render(
      <Pressable role="switch" accessibilityLabel="Assigned to me" onPress={onRow}>
        <Text>Assigned to me</Text>
        <Switch
          testID="inner"
          checked
          onCheckedChange={jest.fn()}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </Pressable>,
    );
    const inner = screen.getByTestId('inner', { includeHiddenElements: true });
    expect(inner.props.role).toBeUndefined();
    expect(inner.props.accessible).toBe(false);
    expect(inner.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(screen.getAllByRole('switch')).toHaveLength(1);
  });

  it('a standalone switch speaks its state once (no "on" value text: J21 read "On, on")', async () => {
    const onChange = jest.fn();
    await render(
      <Switch testID="s" checked onCheckedChange={onChange} accessibilityLabel="Add time" />,
    );
    const s = screen.getByTestId('s');
    expect(s.props.role).toBe('switch');
    expect(s.props['aria-valuetext']).toBe('');
    fireEvent.press(s);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe('segmentFillsByContent', () => {
  it('sizes segments by label from 130 % text (J7 "In progress" at 200 %)', () => {
    expect(segmentFillsByContent(1)).toBe(false);
    expect(segmentFillsByContent(1.29)).toBe(false);
    expect(segmentFillsByContent(1.3)).toBe(true);
    expect(segmentFillsByContent(2)).toBe(true);
    expect(segmentFillsByContent(NaN)).toBe(false);
  });
});
