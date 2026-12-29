/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Pressable, Text } from 'react-native';

import { TestIds } from '@/constants/test-ids';

import { useLinkedWarning } from './linked-warning';

let mockPrefs: { prefs: { seen?: { linkedTaskWarning?: boolean } }; loading: boolean };
jest.mock('@/features/notifications/data/prefs', () => ({ usePrefs: () => mockPrefs }));
const mockSeen = jest.fn();
// The real one needs reanimated and a portal.
jest.mock('@/components/ui/confirm-dialog', () => {
  const RN = require('react-native');
  return {
    ConfirmDialog: (p: { open: boolean; confirmTestID: string; onConfirm(): void }) =>
      p.open ? (
        <RN.Pressable accessibilityRole="button" testID={p.confirmTestID} onPress={p.onConfirm} />
      ) : null,
  };
});
jest.mock('@/data', () => ({ markLinkedWarningSeen: () => mockSeen() }));

const add = jest.fn();

function Harness() {
  const warning = useLinkedWarning();
  return (
    <>
      <Pressable
        accessibilityRole="button"
        testID="ask"
        onPress={() =>
          warning.confirm({ name: 'Home', personal: false, memberIds: ['a', 'b'] }, add)
        }
      >
        <Text>ask</Text>
      </Pressable>
      {warning.element}
    </>
  );
}

const pass = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const alert = () => screen.queryByTestId(TestIds.linkedWarning.add);

beforeEach(() => {
  jest.useFakeTimers();
  add.mockClear();
  mockSeen.mockClear();
});
afterEach(() => jest.useRealTimers());

it('asks once the settings say it was not seen, and adds after "Add"', async () => {
  mockPrefs = { prefs: {}, loading: false };
  await render(<Harness />);
  await fireEvent.press(screen.getByTestId('ask'));
  expect(add).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId(TestIds.linkedWarning.add));
  expect(add).toHaveBeenCalledTimes(1);
  expect(mockSeen).toHaveBeenCalledTimes(1);
});

it('does not ask again when the settings arrive just after the tap', async () => {
  mockPrefs = { prefs: {}, loading: true };
  const view = await render(<Harness />);
  await fireEvent.press(screen.getByTestId('ask'));
  await pass(500);
  expect(alert()).toBeNull();
  expect(add).not.toHaveBeenCalled();

  mockPrefs = { prefs: { seen: { linkedTaskWarning: true } }, loading: false };
  await view.rerender(<Harness />);
  await pass(0);
  expect(alert()).toBeNull();
  expect(add).toHaveBeenCalledTimes(1);
  await pass(5000);
  expect(add).toHaveBeenCalledTimes(1);
});

it('asks when the settings arrive and it was not seen', async () => {
  mockPrefs = { prefs: {}, loading: true };
  const view = await render(<Harness />);
  await fireEvent.press(screen.getByTestId('ask'));
  mockPrefs = { prefs: {}, loading: false };
  await view.rerender(<Harness />);
  await pass(0);
  expect(alert()).not.toBeNull();
  expect(add).not.toHaveBeenCalled();
});

it('asks after two seconds when the settings do not come', async () => {
  mockPrefs = { prefs: {}, loading: true };
  await render(<Harness />);
  await fireEvent.press(screen.getByTestId('ask'));
  await pass(1900);
  expect(alert()).toBeNull();
  await pass(200);
  expect(alert()).not.toBeNull();
  expect(add).not.toHaveBeenCalled();
});
