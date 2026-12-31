/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useTimeStyleStore } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { useTimeStyleSetting } from './use-time-style-setting';

type MockAction = {
  key: string;
  label: string;
  detail?: string;
  checked?: boolean;
  testID?: string;
  onPress(): void;
};
jest.mock('@/components/ui/action-sheet', () => {
  const { Pressable, Text } = require('react-native');
  return {
    ActionSheet: (p: { open: boolean; onClose(): void; actions: MockAction[] }) =>
      p.open
        ? p.actions.map((a) => (
            <Pressable
              key={a.key}
              testID={a.testID}
              role="radio"
              accessibilityState={{ checked: !!a.checked }}
              onPress={() => {
                p.onClose();
                a.onPress();
              }}
            >
              <Text>{`${a.label}, ${a.detail}`}</Text>
            </Pressable>
          ))
        : null,
  };
});
const mockSave = jest.fn();
jest.mock('@/features/notifications/data/prefs', () => ({
  saveTimeStyle: (style: string) => mockSave(style),
}));

const T = TestIds.profile;
function Harness() {
  const setting = useTimeStyleSetting();
  return (
    <>
      {setting.row}
      {setting.elements}
    </>
  );
}
const row = () => screen.getByTestId(T.timeStyleRow);
const option = (style: string) => screen.getByTestId(T.timeStyleOption(style));

beforeEach(async () => {
  jest.clearAllMocks();
  await act(async () => {
    useAuthStore.setState({ pid: 'me' });
    useTimeStyleStore.getState().reset();
  });
});

it('is Time passed until changed; each choice has its example (KD-98)', async () => {
  await render(<Harness />);
  expect(row()).toHaveTextContent(/Show times as.*Time passed/);
  await fireEvent.press(row());
  expect(option('ago')).toBeChecked();
  expect(option('ago')).toHaveTextContent('Time passed, 9 h ago');
  expect(option('date')).toHaveTextContent(/^Date and time, \d+ \w+ .*\d+:\d\d/);
  // The one that is set: nothing is written for someone who changes nothing.
  await fireEvent.press(option('ago'));
  expect(mockSave).not.toHaveBeenCalled();
  await fireEvent.press(row());
  await fireEvent.press(option('date'));
  expect(mockSave).toHaveBeenCalledWith('date');
});

it('shows the choice and can go back', async () => {
  useTimeStyleStore.getState().follow('me', 'date');
  await render(<Harness />);
  expect(row()).toHaveTextContent(/Date and time$/);
  await fireEvent.press(row());
  await fireEvent.press(option('ago'));
  expect(mockSave).toHaveBeenCalledWith('ago');
});
