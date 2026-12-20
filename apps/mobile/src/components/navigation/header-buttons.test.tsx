import { fireEvent, render, screen } from '@testing-library/react-native';
import { Plus } from 'lucide-react-native';
import * as React from 'react';

import {
  HeaderBackButton,
  HeaderIconButton,
  HeaderTextButton,
  leadingTitleGap,
} from './header-buttons';

describe('header buttons (audit P15)', () => {
  it('Cancel is a labelled button that runs on tap', async () => {
    const onPress = jest.fn();
    await render(<HeaderTextButton testID="x.cancel" label="Cancel" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Cancel')).toBeOnTheScreen();
  });

  it('the primary action reports disabled and ignores taps', async () => {
    const onPress = jest.fn();
    await render(<HeaderTextButton label="Create" onPress={onPress} disabled primary />);
    const button = screen.getByRole('button', { name: 'Create' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('back and icon actions are named for screen readers and keep their test IDs', async () => {
    const back = jest.fn();
    await render(
      <>
        <HeaderBackButton testID="x.back" label="Back" onPress={back} />
        <HeaderIconButton icon={Plus} label="Add rule" onPress={jest.fn()} />
      </>,
    );
    await fireEvent.press(screen.getByTestId('x.back'));
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add rule' })).toBeOnTheScreen();
  });

  it('a step title starts at the stack title inset: 16 + 48 + 8 = 72 on Android', () => {
    expect(leadingTitleGap('android')).toBe(8);
    expect(leadingTitleGap('ios')).toBe(0);
    expect(leadingTitleGap('web')).toBe(0);
  });
});
