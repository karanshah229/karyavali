/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc } from '@/data/types';
import { makeProject } from '@/features/tasks/__fixtures__/tasks';
import { useDefaultProjectStore } from '@/features/tasks/stores/default-project';
import { useAuthStore } from '@/stores/auth';

import { useDefaultProjectSetting } from './use-default-project-setting';

type MockAction = {
  key: string;
  label: string;
  checked?: boolean;
  testID?: string;
  onPress(): void;
};
jest.mock('@/components/ui/action-sheet', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    ActionSheet: (p: {
      open: boolean;
      onClose(): void;
      message?: string;
      testID?: string;
      actions: MockAction[];
    }) =>
      p.open ? (
        <View testID={p.testID}>
          <Text>{p.message}</Text>
          {p.actions.map((a) => (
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
              <Text>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null,
  };
});
const mockSave = jest.fn();
let mockStored: string | null = null;
jest.mock('@/features/notifications/data/prefs', () => ({
  usePrefs: () => ({ prefs: { defaultProject: mockStored }, loading: false }),
  saveDefaultProject: (id: string | null) => mockSave(id),
}));
let mockProjects: ProjectDoc[] = [];
const mockReadRole = jest.fn();
jest.mock('@/data', () => ({
  useAllProjects: () => ({ data: mockProjects, loading: false, error: null }),
  useProjects: () => ({
    data: mockProjects.filter((p) => !p.archived),
    loading: false,
    error: null,
  }),
  useProjectRole: (p: { id: string }) => {
    mockReadRole(p.id);
    return { permissions: { editTasks: p.id !== 'club' }, loading: false };
  },
}));

const T = TestIds.profile;
function Harness() {
  const setting = useDefaultProjectSetting();
  return (
    <>
      {setting.row}
      {setting.elements}
    </>
  );
}
const option = (id: string) => screen.queryByTestId(T.defaultProjectOption(id));
const row = () => screen.getByTestId(T.defaultProjectRow);
const start = (id: string | null, loading = false) =>
  act(async () => useDefaultProjectStore.setState({ value: { id, loading } }));

beforeEach(async () => {
  jest.clearAllMocks();
  mockStored = null;
  mockProjects = [
    makeProject({ id: 'personal_me', name: 'Personal', personal: true }),
    makeProject({ id: 'home', name: 'Home' }),
    makeProject({ id: 'club', name: 'Book club' }),
    makeProject({ id: 'old', name: 'Old', archived: true }),
  ];
  await act(async () => useAuthStore.setState({ pid: 'me' }));
  await start(null);
});

describe('Default project in Settings (KD-101)', () => {
  it('is Personal until one is chosen from the projects where I can add tasks', async () => {
    await render(<Harness />);
    expect(row()).toHaveTextContent(/Default project.*Personal/);
    // No role is read before the menu opens.
    expect(mockReadRole).not.toHaveBeenCalled();
    await fireEvent.press(row());
    expect(option('personal_me')).toBeChecked();
    expect(option('home')).not.toBeChecked();
    expect(option('club')).toBeNull();
    expect(option('old')).toBeNull();
    await fireEvent.press(option('home')!);
    expect(mockSave).toHaveBeenCalledWith('home');
    expect(screen.queryByTestId(T.defaultProjectSheet)).toBeNull();
  });

  it('shows the chosen one; the same again saves nothing, Personal clears it', async () => {
    mockStored = 'home';
    await start('home');
    await render(<Harness />);
    expect(row()).toHaveTextContent(/Home$/);
    await fireEvent.press(row());
    expect(option('home')).toBeChecked();
    await fireEvent.press(option('home')!);
    expect(mockSave).not.toHaveBeenCalled();
    await fireEvent.press(row());
    await fireEvent.press(option('personal_me')!);
    expect(mockSave).toHaveBeenCalledWith(null);
  });

  it('says Personal while the chosen one is archived; tapping Personal forgets it', async () => {
    mockStored = 'old';
    await render(<Harness />);
    expect(row()).toHaveTextContent(/Personal$/);
    await fireEvent.press(row());
    expect(option('personal_me')).toBeChecked();
    await fireEvent.press(option('personal_me')!);
    expect(mockSave).toHaveBeenCalledWith(null);
  });

  it('names no project before it is known', async () => {
    await start(null, true);
    await render(<Harness />);
    expect(row()).toHaveTextContent(/^Default project$/);
  });
});
