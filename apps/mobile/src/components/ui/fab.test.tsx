import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { hiddenWhileEmpty } from '@/components/empty-state';
import { layout, size } from '@/theme/tokens';

import { Fab, FAB_CLEARANCE } from './fab';

describe('Fab (ux-spec §9.8, KD-30)', () => {
  it('is an icon-only button named by its label, in brand primary, bottom-right', async () => {
    const onPress = jest.fn();
    await render(<Fab accessibilityLabel="New template" testID="fab" onPress={onPress} />);
    const fab = screen.getByRole('button', { name: 'New template' });
    expect(fab.props.testID).toBe('fab');
    expect(fab.props.className).toContain('bg-primary');
    expect(fab.props.className).toContain('rounded-pill');
    expect(fab.props.className).toContain('size-fab');
    expect(fab.props.className).toContain('absolute right-4');
    expect(fab).toHaveStyle({ bottom: 16 });
    await fireEvent.press(fab);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('sits higher by bottomOffset (a screen without a tab bar)', async () => {
    await render(
      <Fab accessibilityLabel="New task" testID="fab" onPress={jest.fn()} bottomOffset={34} />,
    );
    expect(screen.getByTestId('fab')).toHaveStyle({ bottom: 50 });
  });

  it('is skipped by screen readers while an empty state offers the same action', async () => {
    await render(
      <Fab
        {...hiddenWhileEmpty(true)}
        accessibilityLabel="Add field"
        testID="fab"
        onPress={jest.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Add field' })).toBeNull();
    const fab = screen.getByTestId('fab', { includeHiddenElements: true });
    expect(fab.props.accessibilityElementsHidden).toBe(true);
    expect(fab.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('is announced when the list has rows', async () => {
    await render(
      <Fab {...hiddenWhileEmpty(false)} accessibilityLabel="Add field" onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Add field' })).toBeOnTheScreen();
  });

  it('lists clear it: offset, its size and a groups gap', () => {
    expect(FAB_CLEARANCE).toBe(16 + size.fab + layout.groups);
    expect(FAB_CLEARANCE).toBe(96);
  });
});
