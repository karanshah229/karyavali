/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useAuthStore } from '@/stores/auth';

import { StatusesScreen } from './statuses-screen';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ projectId: 'p1' }),
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock('../components/status-editors', () => ({
  EditStatusSheet: () => null,
  DeleteStatusDialog: () => null,
}));
jest.mock('@/data', () => ({
  moveColumn: jest.fn(),
  useBoardTasks: () => ({ data: [], loading: false, error: null }),
  useProject: () => ({
    data: {
      id: 'p1',
      ownerId: 'me',
      archived: false,
      columns: [
        { id: 'todo', name: 'To do', category: 'open' },
        { id: 'doing', name: 'Doing', category: 'in_progress' },
        { id: 'done', name: 'Done', category: 'done' },
      ],
    },
    loading: false,
  }),
}));

beforeEach(() => {
  useAuthStore.setState({ pid: 'me' });
});

/**
 * Regression for "To / do", "Doin / g" at 200 % text: the type label (which never shrinks) left
 * the flex-1 name a sliver. Name and type now share one wrapping line, so the type moves under
 * the name instead (NativeWind classes are not resolved in Jest, so the classes are checked).
 */
describe('StatusesScreen (J6) row layout', () => {
  it('name and type sit in a wrapping line; the name is not squeezed by flex-1', async () => {
    await render(<StatusesScreen />);
    expect(screen.getByTestId(TestIds.statuses.row('doing'))).toBeTruthy();
    const name = screen.getByText('Doing');
    expect(name.props.className ?? '').not.toMatch(/\bflex-1\b/);
    // Nearest View holding the name (the Text host may be wrapped by composite components).
    let line = name.parent;
    while (line && line.type !== 'View') line = line.parent;
    expect(line?.props.className).toMatch(/\bflex-wrap\b/);
    expect(line?.props.className).toMatch(/\bflex-1\b/);
    expect(screen.getByText('In progress')).toBeTruthy();
  });
});
