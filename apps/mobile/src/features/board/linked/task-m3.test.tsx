/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Keyboard, Pressable } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import * as data from '@/data';
import type { ProjectDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';

import { useTaskM3 } from './task-m3';

let mockOnline = true;
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: () => mockOnline }));
jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('../components/copy-sheet', () => ({ CopySheet: () => null }));
jest.mock('../components/linked-warning', () => ({
  useLinkedWarning: () => ({ confirm: (_p: unknown, fn: () => void) => fn(), element: null }),
}));
jest.mock('@/data', () => ({
  addLinkedTask: jest.fn(),
  removeLinkedTask: jest.fn(),
  moveTaskToProject: jest.fn(),
  linkedTaskId: () => 'mirror_1',
  useBoardTasks: () => ({ data: [], loading: false, error: null }),
  usePinLookup: () => ({ projects: new Set<string>() }),
  useProjectRole: () => ({ role: 'owner', loading: false }),
  useProjects: jest.fn(),
  useTask: () => ({ data: null, loading: false, error: null }),
}));

const m = data as jest.Mocked<typeof data>;
const personal = makeProject({ id: 'personal_me', name: 'Personal', key: 'ME', personal: true });
const club = makeProject({ id: 'club', name: 'Book club', key: 'BC' });

/** T3's Project row, wired to the hook as task-detail-screen.tsx does. */
function Row({ canEdit = true }: { canEdit?: boolean }) {
  const m3 = useTaskM3({
    task: makeTask({ id: 't1', projectId: personal.id }),
    project: personal,
    canEdit,
    taskOnly: false,
    shortId: 'ME-1',
    parentShortId: null,
    nameOf: (id) => id,
  });
  return (
    <>
      <Pressable role="button" testID="row" disabled={!m3.canMove} onPress={m3.startMove} />
      {m3.elements}
      {m3.banner}
    </>
  );
}

function projects(list: ProjectDoc[], loading = false) {
  m.useProjects.mockReturnValue({ data: list, loading, error: null });
}

describe('Project row of a written task (KD-2)', () => {
  beforeEach(() => {
    mockOnline = true;
  });

  it('opens with only Personal: shows where the task is and how to get another project', async () => {
    projects([personal]);
    await render(<Row />);
    expect(screen.getByTestId('row')).toBeEnabled();
    await fireEvent.press(screen.getByTestId('row'));
    expect(screen.getByTestId(TestIds.projectPicker.current)).toHaveTextContent(
      /Personal.*This task is here now/,
    );
    expect(screen.getByTestId(TestIds.projectPicker.empty)).toHaveTextContent(
      /No other projects.*Make another project/,
    );
  });

  it('opens offline with only Personal too', async () => {
    mockOnline = false;
    projects([personal]);
    await render(<Row />);
    await fireEvent.press(screen.getByTestId('row'));
    expect(screen.getByTestId(TestIds.projectPicker.current)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.projectPicker.empty)).toBeOnTheScreen();
  });

  it('does not say "No other projects" while the projects are loading', async () => {
    projects([], true);
    await render(<Row />);
    await fireEvent.press(screen.getByTestId('row'));
    expect(screen.getByTestId(TestIds.projectPicker.current)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.projectPicker.loading)).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.projectPicker.empty)).toBeNull();
  });

  it('lists the current project first, then the ones it can move to', async () => {
    projects([personal, club]);
    await render(<Row />);
    await fireEvent.press(screen.getByTestId('row'));
    expect(screen.getByTestId(TestIds.projectPicker.current)).toHaveTextContent(/Personal/);
    expect(screen.getByTestId(TestIds.projectPicker.row('club'))).toBeOnTheScreen();
    expect(screen.queryByTestId(TestIds.projectPicker.row('personal_me'))).toBeNull();
    expect(screen.queryByTestId(TestIds.projectPicker.empty)).toBeNull();
  });

  it('hides the keyboard before asking about the move, so it never covers the buttons', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    projects([personal, club]);
    await render(<Row />);
    await fireEvent.press(screen.getByTestId('row'));
    expect(dismiss).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(TestIds.projectPicker.row('club')));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(TestIds.moveConfirm.move)).toBeOnTheScreen();
    dismiss.mockRestore();
  });

  it('says who can move it when an open subtask has an approver (KD-94)', async () => {
    m.moveTaskToProject.mockResolvedValue({ ok: false, code: 'needs_approver' });
    projects([personal, club]);
    await render(<Row />);
    await fireEvent.press(screen.getByTestId('row'));
    await fireEvent.press(screen.getByTestId(TestIds.projectPicker.row('club')));
    await fireEvent.press(screen.getByTestId(TestIds.moveConfirm.move));
    expect(screen.getByTestId(TestIds.taskM3.moveError)).toHaveTextContent(/Only the approver/);
    expect(screen.queryByTestId(TestIds.taskM3.moveRetry)).toBeNull();
  });

  it('stays read-only for people who cannot move the task', async () => {
    projects([personal, club]);
    await render(<Row canEdit={false} />);
    expect(screen.getByTestId('row')).toBeDisabled();
  });
});
