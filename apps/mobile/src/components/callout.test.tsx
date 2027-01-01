import { fireEvent, render, screen } from '@testing-library/react-native';
import { ArrowRight, BellOff } from 'lucide-react-native';
import * as React from 'react';

import { Callout } from './callout';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 390, height: 800, scale: 1, fontScale: 1 })),
}));
const useWindowDimensions = (
  jest.requireMock('react-native/Libraries/Utilities/useWindowDimensions') as { default: jest.Mock }
).default;

describe('Callout', () => {
  it('shows the text, a text action and a labelled dismiss X', async () => {
    const onTurnOn = jest.fn();
    const onDismiss = jest.fn();
    await render(
      <Callout
        testID="c"
        icon={BellOff}
        actions={[{ label: 'Turn on', testID: 'on', onPress: onTurnOn }]}
        onDismiss={onDismiss}
        dismissLabel="Dismiss"
        dismissTestID="x"
      >
        Notifications are off.
      </Callout>,
    );
    expect(screen.getByText('Notifications are off.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('on'));
    expect(onTurnOn).toHaveBeenCalled();
    const x = screen.getByTestId('x');
    expect(x.props.accessibilityLabel).toBe('Dismiss');
    await fireEvent.press(x);
    expect(onDismiss).toHaveBeenCalled();
  });

  it('compact: the action sits beside the text, and under it at large text', async () => {
    const card = (
      <Callout
        testID="c"
        compact
        actions={[{ label: 'Turn on', testID: 'on', onPress: jest.fn() }]}
      >
        Notifications are off
      </Callout>
    );
    const view = await render(card);
    expect(screen.getByTestId('c').props.className).toContain('items-center');
    useWindowDimensions.mockReturnValue({ width: 390, height: 800, scale: 1, fontScale: 2 });
    await view.rerender(React.cloneElement(card, { icon: BellOff }));
    expect(screen.getByTestId('c').props.className).toContain('items-start');
    expect(screen.getByTestId('on')).toBeTruthy();
    useWindowDimensions.mockReturnValue({ width: 390, height: 800, scale: 1, fontScale: 1 });
  });

  it('a title is a heading; the body under it is muted', async () => {
    await render(
      <Callout title="See who's on Karyavali" titleTestID="t">
        Assign tasks to people you know.
      </Callout>,
    );
    expect(screen.getByTestId('t').props.role).toBe('heading');
    expect(screen.getByText('Assign tasks to people you know.').props.className).toContain(
      'text-muted-foreground',
    );
  });

  it('one filled action, the rest are text buttons', async () => {
    await render(
      <Callout
        actions={[
          { label: 'Allow contacts', testID: 'allow', onPress: jest.fn(), primary: true },
          { label: 'Add by phone number', testID: 'phone', onPress: jest.fn() },
        ]}
      >
        Body
      </Callout>,
    );
    expect(screen.getByText('Allow contacts').props.className).toContain('text-primary-foreground');
    expect(screen.getByText('Add by phone number').props.className).toContain('text-primary');
    expect(screen.getByText('Add by phone number').props.className).not.toContain(
      'text-primary-foreground',
    );
  });

  it('the whole callout can be one button', async () => {
    const onPress = jest.fn();
    await render(
      <Callout
        testID="go"
        tone="primary"
        icon={ArrowRight}
        onPress={onPress}
        accessibilityLabel="Go to HOME-12"
      >
        Go to HOME-12
      </Callout>,
    );
    const go = screen.getByTestId('go');
    expect(go.props.accessibilityRole).toBe('button');
    await fireEvent.press(go);
    expect(onPress).toHaveBeenCalled();
  });
});
