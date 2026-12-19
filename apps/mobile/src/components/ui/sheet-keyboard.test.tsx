import { act, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Keyboard, StyleSheet, Text } from 'react-native';
import * as SafeArea from 'react-native-safe-area-context';

import { Sheet, type SheetRef } from './sheet';
import { SheetBody, SheetFooter } from './sheet-header';
import { SheetKeyboardContext, useSheetKeyboardOpen } from './sheet-keyboard';

const NAV_BAR = 24;

beforeEach(() => {
  jest
    .spyOn(SafeArea, 'useSafeAreaInsets')
    .mockReturnValue({ top: 0, right: 0, bottom: NAV_BAR, left: 0 });
});

afterEach(() => jest.restoreAllMocks());

function footerPadding() {
  return StyleSheet.flatten(screen.getByTestId('footer').props.style).paddingBottom;
}

describe('SheetFooter and the keyboard (KD-17)', () => {
  it('pads for the navigation bar while the keyboard is down', async () => {
    await render(
      <SheetKeyboardContext.Provider value={false}>
        <SheetFooter testID="footer">
          <Text>Done</Text>
        </SheetFooter>
      </SheetKeyboardContext.Provider>,
    );
    expect(footerPadding()).toBe(NAV_BAR + 12);
  });

  it('drops the navigation-bar inset while the keyboard is up, so Done sits right on it', async () => {
    await render(
      <SheetKeyboardContext.Provider value>
        <SheetFooter testID="footer">
          <Text>Done</Text>
        </SheetFooter>
      </SheetKeyboardContext.Provider>,
    );
    expect(footerPadding()).toBe(12);
  });
});

describe('SheetBody', () => {
  it('is a shrinking scroll view, so the footer under it stays in the sheet', async () => {
    await render(
      <SheetBody testID="body">
        <Text>Name</Text>
      </SheetBody>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('body').props.style)).toMatchObject({
      flexShrink: 1,
    });
  });
});

describe('Sheet', () => {
  function Probe() {
    return <Text testID="probe">{useSheetKeyboardOpen() ? 'open' : 'closed'}</Text>;
  }

  it('tells its content when the keyboard is up', async () => {
    const listeners: Record<string, (e: { endCoordinates: { height: number } }) => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      event: string,
      callback: (e: { endCoordinates: { height: number } }) => void,
    ) => {
      listeners[event] = callback;
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);
    const ref = React.createRef<SheetRef>();
    await render(
      <Sheet ref={ref} accessibilityLabel="People">
        <Probe />
      </Sheet>,
    );
    await act(async () => ref.current?.present());
    expect(screen.getByTestId('probe')).toHaveTextContent('closed');

    // iOS listens to keyboardWill*, Android to keyboardDid*.
    await act(async () =>
      (listeners.keyboardWillShow ?? listeners.keyboardDidShow)?.({
        endCoordinates: { height: 300 },
      }),
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('open');

    await act(async () =>
      (listeners.keyboardWillHide ?? listeners.keyboardDidHide)?.({
        endCoordinates: { height: 0 },
      }),
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('closed');
  });
});
