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

/** D5 (F-5c): rows show the status name only: no type label or icon. */
describe('StatusesScreen (J6) rows', () => {
  it('shows each status by name, without its type', async () => {
    await render(<StatusesScreen />);
    const row = screen.getByTestId(TestIds.statuses.row('doing'));
    expect(row.props.accessibilityLabel).toBe('Doing');
    expect(screen.getByText('Doing')).toBeTruthy();
    expect(screen.queryByText('In progress')).toBeNull();
    expect(screen.queryByText('Not started')).toBeNull();
  });
});
