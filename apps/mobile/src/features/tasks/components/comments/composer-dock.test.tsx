import { act, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { StyleSheet, Text } from 'react-native';
import { KeyboardEvents } from 'react-native-keyboard-controller';

import { TestIds } from '@/constants/test-ids';

import { DetailScrollWithComposer, useComposerDock, type DetailScrollRef } from './composer-dock';

type Listener = (e: { height: number }) => void;

function listeners() {
  const calls = (KeyboardEvents.addListener as jest.Mock).mock.calls as [string, Listener][];
  return async (name: string, e = { height: 300 }) =>
    await act(() => calls.filter(([n]) => n === name).forEach(([, fn]) => fn(e)));
}

let dockApi: ReturnType<typeof useComposerDock> = null;
function Probe() {
  const api = useComposerDock();
  React.useEffect(() => {
    dockApi = api;
  }, [api]);
  return <Text>Add a comment</Text>;
}

function Screen() {
  const scroll = React.useRef<DetailScrollRef>(null);
  return (
    <DetailScrollWithComposer scrollRef={scroll} contentContainerStyle={{}} composer={<Probe />}>
      <Text>Task</Text>
    </DetailScrollWithComposer>
  );
}

const display = () =>
  StyleSheet.flatten(
    screen.getByTestId(TestIds.composer.dock, { includeHiddenElements: true }).props.style,
  )?.display ?? 'flex';

beforeEach(() => {
  (KeyboardEvents.addListener as jest.Mock).mockClear();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('DetailScrollWithComposer (KD-38)', () => {
  it('steps aside while another field has the keyboard, and comes back after', async () => {
    await render(<Screen />);
    const fire = listeners();
    expect(display()).toBe('flex');
    // The notes take the keyboard: the composer is hidden but stays mounted.
    await fire('keyboardWillShow');
    expect(display()).toBe('none');
    expect(screen.getByText('Add a comment', { includeHiddenElements: true })).toBeTruthy();
    await fire('keyboardDidHide');
    expect(display()).toBe('flex');
  });

  it('stays while its own field has the keyboard, and steps aside when focus moves on', async () => {
    await render(<Screen />);
    const fire = listeners();
    await act(() => dockApi?.focusChanged(true));
    await fire('keyboardWillShow');
    expect(display()).toBe('flex');
    // Focus moves to the notes with the keyboard staying up.
    await act(() => dockApi?.focusChanged(false));
    await act(() => jest.advanceTimersByTime(200));
    expect(display()).toBe('none');
    // A reply brings it back.
    await act(() => dockApi?.replyStarted());
    expect(display()).toBe('flex');
  });

  it('does not flicker when its field loses focus because the keyboard closes', async () => {
    await render(<Screen />);
    const fire = listeners();
    await act(() => dockApi?.focusChanged(true));
    await fire('keyboardWillShow');
    await act(() => dockApi?.focusChanged(false));
    await fire('keyboardWillHide');
    await act(() => jest.advanceTimersByTime(200));
    expect(display()).toBe('flex');
  });
});
