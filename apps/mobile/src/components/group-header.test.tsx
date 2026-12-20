import { fireEvent, render, screen } from '@testing-library/react-native';
import { CircleAlert } from 'lucide-react-native';
import * as React from 'react';
import { Text } from 'react-native';

import { GroupHeader } from './group-header';
import { GroupItem, groupPosition, groupPositionAt, RowGroup } from './row-group';

describe('GroupHeader', () => {
  it('reads "Name · n" as a heading when it does not fold', async () => {
    await render(<GroupHeader testID="h" title="Today" count={3} />);
    const header = screen.getByTestId('h');
    expect(header.props.role).toBe('heading');
    expect(header.props.accessibilityLabel).toBe('Today · 3');
    expect(screen.getByText('Today · 3')).toBeTruthy();
  });

  it('folds: a button with expanded state that calls onToggle', async () => {
    const onToggle = jest.fn();
    await render(
      <GroupHeader
        testID="h"
        title="Overdue"
        count={2}
        icon={CircleAlert}
        tone="destructive"
        expanded={false}
        onToggle={onToggle}
        accessibilityLabel="Overdue, 2 tasks"
      />,
    );
    const header = screen.getByTestId('h');
    expect(header.props.role).toBe('button');
    expect(header.props.accessibilityState).toMatchObject({ expanded: false });
    expect(header.props.accessibilityLabel).toBe('Overdue, 2 tasks');
    await fireEvent.press(header);
    expect(onToggle).toHaveBeenCalled();
  });

  it('a lane header: leading element, heading role, long-press and actions', async () => {
    const onToggle = jest.fn();
    const onLongPress = jest.fn();
    const onAction = jest.fn();
    await render(
      <GroupHeader
        testID="h"
        placement="column"
        title="Amit"
        count={0}
        leading={<Text>A</Text>}
        expanded
        onToggle={onToggle}
        onLongPress={onLongPress}
        heading
        accessibilityActions={[{ name: 'collapseAll', label: 'Collapse all lanes' }]}
        onAccessibilityAction={onAction}
      />,
    );
    const header = screen.getByTestId('h');
    expect(header.props.role).toBe('heading');
    expect(header.props.accessibilityState).toMatchObject({ expanded: true });
    expect(screen.getByText('A')).toBeTruthy();
    expect(screen.getByText('Amit · 0')).toBeTruthy();
    await fireEvent(header, 'longPress');
    expect(onLongPress).toHaveBeenCalled();
    await fireEvent(header, 'accessibilityAction', { nativeEvent: { actionName: 'collapseAll' } });
    expect(onAction).toHaveBeenCalled();
    await fireEvent.press(header);
    expect(onToggle).toHaveBeenCalled();
  });

  it('leaves the count out when none is given', async () => {
    await render(<GroupHeader title="Recent" />);
    expect(screen.getByText('Recent')).toBeTruthy();
  });
});

describe('row groups', () => {
  it('works out first, middle, last and only', () => {
    expect(groupPosition(false, false)).toBe('only');
    expect(groupPosition(false, true)).toBe('first');
    expect(groupPosition(true, true)).toBe('middle');
    expect(groupPosition(true, false)).toBe('last');
    expect([0, 1, 2].map((i) => groupPositionAt(i, 3))).toEqual(['first', 'middle', 'last']);
    expect(groupPositionAt(0, 1)).toBe('only');
  });

  it('draws the hairline above every row but the first', async () => {
    const { toJSON, rerender } = await render(
      <GroupItem testID="g" position="first" inset={52}>
        <Text>Row</Text>
      </GroupItem>,
    );
    const count = () => (toJSON() as { children: unknown[] }).children.length;
    expect(count()).toBe(1);
    await rerender(
      <GroupItem testID="g" position="middle" inset={52}>
        <Text>Row</Text>
      </GroupItem>,
    );
    expect(count()).toBe(2);
  });

  it('a RowGroup draws the fill once; its rows draw only the hairline (no seam between rows)', async () => {
    await render(
      <RowGroup testID="group">
        <GroupItem testID="a" position="first" inset={52} inGroup>
          <Text>A</Text>
        </GroupItem>
        <GroupItem testID="b" position="last" inset={52} inGroup>
          <Text>B</Text>
        </GroupItem>
      </RowGroup>,
    );
    const cls = (id: string) => String(screen.getByTestId(id).props.className ?? '');
    expect(cls('group')).toContain('bg-card');
    expect(cls('group')).toContain('rounded-group');
    for (const id of ['a', 'b']) {
      expect(cls(id)).not.toContain('bg-card');
      expect(cls(id)).not.toContain('mx-gutter');
      expect(cls(id)).not.toContain('rounded');
    }
    // The second row still draws its inset hairline.
    expect(screen.getByTestId('b').children).toHaveLength(2);
  });
});
