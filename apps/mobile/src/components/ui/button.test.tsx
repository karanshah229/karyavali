import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { Button } from './button';
import { Text } from './text';

describe('Button', () => {
  it('is exposed to screen readers as a button with its label', async () => {
    await render(
      <Button accessibilityLabel="Send code">
        <Text>Send code</Text>
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Send code' })).toBeOnTheScreen();
  });

  it('calls onPress when tapped', async () => {
    const onPress = jest.fn();
    await render(
      <Button onPress={onPress}>
        <Text>Continue</Text>
      </Button>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('reports the disabled state and ignores taps', async () => {
    const onPress = jest.fn();
    await render(
      <Button disabled onPress={onPress}>
        <Text>Done</Text>
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Done' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});
