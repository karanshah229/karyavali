/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Pressable, Text, View } from 'react-native';

import { useConfirm, type ConfirmRequest } from './confirm-dialog';

jest.mock('@/components/ui/alert-dialog', () => {
  const stub = require('@/features/tasks/__fixtures__/stubs').alertDialogStub;
  const { Pressable } = require('react-native');
  // The action keeps its className so the red (destructive) style can be checked.
  return {
    ...stub,
    AlertDialogAction: ({ children, onPress, testID, className }: Record<string, never>) => (
      <Pressable role="button" testID={testID} onPress={onPress} className={className}>
        {children}
      </Pressable>
    ),
  };
});

function Harness({ request }: { request: ConfirmRequest }) {
  const { confirm, element } = useConfirm();
  return (
    <View>
      <Pressable role="button" testID="ask" onPress={() => confirm(request)}>
        <Text>Ask</Text>
      </Pressable>
      {element}
    </View>
  );
}

describe('useConfirm (D15)', () => {
  it('asks first; the red action runs only on confirm', async () => {
    const onConfirm = jest.fn();
    await render(
      <Harness
        request={{
          title: 'Archive task?',
          confirmLabel: 'Archive',
          confirmTestID: 'ok',
          cancelTestID: 'no',
          onConfirm,
        }}
      />,
    );
    expect(screen.queryByText('Archive task?')).toBeNull();
    await fireEvent.press(screen.getByTestId('ask'));
    expect(screen.getByText('Archive task?')).toBeTruthy();
    expect(screen.getByTestId('ok').props.className).toContain('bg-destructive');
    await fireEvent.press(screen.getByTestId('ok'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Archive task?')).toBeNull();
  });

  it('Cancel does nothing', async () => {
    const onConfirm = jest.fn();
    await render(
      <Harness
        request={{ title: 'Remove?', confirmLabel: 'Remove', cancelTestID: 'no', onConfirm }}
      />,
    );
    await fireEvent.press(screen.getByTestId('ask'));
    await fireEvent.press(screen.getByTestId('no'));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByText('Remove?')).toBeNull();
  });

  it('destructive: false gives a plain action', async () => {
    await render(
      <Harness
        request={{
          title: 'Send?',
          confirmLabel: 'Send',
          confirmTestID: 'ok',
          destructive: false,
          onConfirm: jest.fn(),
        }}
      />,
    );
    await fireEvent.press(screen.getByTestId('ask'));
    expect(screen.getByTestId('ok').props.className ?? '').not.toContain('bg-destructive');
  });
});
