/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { MemberHistoryScreen } from './member-history-screen';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ projectId: 'p1' }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('@/features/tasks/components/option-menu', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    OptionMenu: ({
      sections,
      onSelect,
    }: {
      sections: { options: { key: string; label: string; testID?: string }[] }[];
      onSelect(key: string): void;
    }) => (
      <View>
        {sections[0]!.options.map((o) => (
          <Pressable
            accessibilityRole="button"
            key={o.key}
            testID={o.testID}
            onPress={() => onSelect(o.key)}
          >
            <Text>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    ),
  };
});
jest.mock('../hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ nameOf: (id: string) => (id === 'amit' ? 'Amit' : null) }),
}));

let mockRole: 'owner' | 'member' = 'owner';
jest.mock('@/data', () => ({
  millis: () => new Date(2026, 11, 5, 9).getTime(),
  useProject: () => ({ data: { id: 'p1', ownerId: 'me' }, loading: false }),
  useProjectRole: () => ({ role: mockRole, loading: false }),
  useProjectHistory: () => ({
    loading: false,
    error: null,
    data: [
      { id: 'e1', type: 'member_left', actorId: 'amit', old: null, new: null, meta: null },
      {
        id: 'e2',
        type: 'field_added',
        actorId: 'me',
        old: null,
        new: 'Cost',
        meta: { fieldName: 'Cost', fieldType: 'number', typeLabel: 'Number' },
      },
      {
        id: 'e3',
        type: 'rule_paused',
        actorId: null,
        old: null,
        new: 'r1',
        meta: { ruleName: 'Hand off', code: 'too_often', label: null },
      },
    ],
  }),
}));

beforeEach(() => {
  useAuthStore.setState({ pid: 'me' });
});

describe('MemberHistoryScreen (J13, 12B.18)', () => {
  it('Owner filters All · People · Fields and rules', async () => {
    mockRole = 'owner';
    await render(<MemberHistoryScreen />);
    expect(screen.getByTestId(TestIds.memberHistory.filter)).toBeTruthy();
    expect(screen.getByTestId(TestIds.memberHistory.entry('e1'))).toHaveTextContent(
      /^Amit left the project/,
    );
    expect(screen.getByTestId(TestIds.memberHistory.entry('e2'))).toHaveTextContent(
      /^You added the field Cost \(Number\)/,
    );
    expect(screen.getByTestId(TestIds.memberHistory.entry('e3'))).toHaveTextContent(
      /^The rule "Hand off" paused: it ran too often/,
    );

    await fireEvent.press(screen.getByTestId(TestIds.memberHistory.filterOption('people')));
    expect(screen.getByTestId(TestIds.memberHistory.entry('e1'))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.memberHistory.entry('e2'))).toBeNull();

    await fireEvent.press(screen.getByTestId(TestIds.memberHistory.filterOption('fields')));
    expect(screen.queryByTestId(TestIds.memberHistory.entry('e1'))).toBeNull();
    expect(screen.getByTestId(TestIds.memberHistory.entry('e2'))).toBeTruthy();
    expect(screen.getByTestId(TestIds.memberHistory.entry('e3'))).toBeTruthy();
  });

  it('Members see people events only and no filter', async () => {
    mockRole = 'member';
    await render(<MemberHistoryScreen />);
    expect(screen.queryByTestId(TestIds.memberHistory.filter)).toBeNull();
    expect(screen.getByTestId(TestIds.memberHistory.entry('e1'))).toBeTruthy();
    expect(screen.queryByTestId(TestIds.memberHistory.entry('e2'))).toBeNull();
    expect(screen.queryByTestId(TestIds.memberHistory.entry('e3'))).toBeNull();
  });
});
