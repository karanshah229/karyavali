/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { ProjectPickerSheet } from './project-picker-sheet';

const mockHome = makeProject();
const mockClub = makeProject({ id: 'club', name: 'Book club', key: 'BC' });
const mockUseTask = jest.fn((_p: string | null, _t: string | null) => ({
  data: null,
  loading: false,
  error: null,
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => true }));
jest.mock('./linked-warning', () => ({
  useLinkedWarning: () => ({ confirm: (_p: unknown, fn: () => void) => fn(), element: null }),
}));
jest.mock('@/data', () => ({
  addLinkedTask: jest.fn(),
  removeLinkedTask: jest.fn(),
  // Same as data/m3-board.ts, without Firebase.
  linkedTaskId: (t: { projectId: string; id: string }) => {
    const C = require('@karyavali/shared');
    const s = C.originalOf(t.projectId, t.id, t);
    return C.mirrorDocId(s.projectId, s.taskId);
  },
  usePinLookup: () => ({ projects: new Set<string>() }),
  useProjectRole: () => ({ role: 'owner', loading: false }),
  useProjects: () => ({ data: [mockHome, mockClub], loading: false, error: null }),
  useTask: (p: string | null, t: string | null) => mockUseTask(p, t),
}));

describe('ProjectPickerSheet', () => {
  it('opens on a new-task draft (no id yet) without looking up Linked tasks', async () => {
    const draft = makeTask({ id: '', projectId: mockHome.id });
    await render(
      <ProjectPickerSheet
        open
        mode="move"
        task={draft}
        taskProject={mockHome}
        shortId={null}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByTestId(TestIds.projectPicker.row('club'))).toBeOnTheScreen();
    expect(mockUseTask).toHaveBeenCalledWith(null, null);
  });

  it('looks up the Linked task of a written task in each project', async () => {
    const task = makeTask({ id: 't1', projectId: mockHome.id });
    await render(
      <ProjectPickerSheet
        open
        mode="add"
        task={task}
        taskProject={mockHome}
        shortId="HOME-1"
        onClose={jest.fn()}
      />,
    );
    expect(mockUseTask).toHaveBeenCalledWith('club', `mirror_${mockHome.id}__t1`);
  });
});
