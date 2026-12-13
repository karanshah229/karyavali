/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import type { Column } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';
import type { ProjectDoc } from '@/data';
import { AUTOSAVE_MS } from '@/hooks/use-autosave-text';

import { EditStatusSheet } from './status-editors';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/ui/action-sheet', () => {
  const { View } = require('react-native');
  return {
    ControlledSheet: ({
      open,
      testID,
      children,
    }: {
      open: boolean;
      testID?: string;
      children: React.ReactNode;
    }) => (open ? <View testID={testID}>{children}</View> : null),
  };
});
jest.mock('@/components/ui/sheet', () => ({
  SheetTextInput: require('react-native').TextInput,
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/features/rules/data/rules', () => ({
  useRules: () => ({ data: [], loading: false, error: null }),
}));
const mockAdd = jest.fn();
const mockUpdate = jest.fn();
jest.mock('@/data', () => ({
  addColumn: (...args: unknown[]) => mockAdd(...args),
  updateColumn: (...args: unknown[]) => mockUpdate(...args),
  deleteColumn: jest.fn(),
}));

const columns: Column[] = [
  { id: 'todo', name: 'To do', category: 'open', order: 'a0' },
  { id: 'doing', name: 'Doing', category: 'in_progress', order: 'a1' },
  { id: 'done', name: 'Done', category: 'done', order: 'a2' },
];
const project = { id: 'p1', columns } as unknown as ProjectDoc;
const doing = columns[1] as Column;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

describe('EditStatusSheet (J7, D14)', () => {
  it('Edit status has no Save; the name saves after a pause', async () => {
    await render(
      <EditStatusSheet
        project={project}
        state={{ mode: 'edit', column: doing }}
        onClose={jest.fn()}
        onDelete={jest.fn()}
      />,
    );
    expect(screen.queryByTestId(TestIds.editStatus.save)).toBeNull();
    expect(screen.queryByTestId(TestIds.editStatus.add)).toBeNull();
    await fireEvent.changeText(screen.getByTestId(TestIds.editStatus.nameInput), 'Review');
    expect(mockUpdate).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(mockUpdate).toHaveBeenCalledWith(project, 'doing', { name: 'Review' });
  });

  it('an emptied name goes back on blur with a message', async () => {
    await render(
      <EditStatusSheet
        project={project}
        state={{ mode: 'edit', column: doing }}
        onClose={jest.fn()}
        onDelete={jest.fn()}
      />,
    );
    const input = screen.getByTestId(TestIds.editStatus.nameInput);
    await fireEvent.changeText(input, ' ');
    await fireEvent(input, 'blur');
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(input.props.value).toBe('Doing');
    expect(screen.getByTestId(TestIds.editStatus.nameReverted)).toBeTruthy();
  });

  it('Position saves on tap', async () => {
    await render(
      <EditStatusSheet
        project={project}
        state={{ mode: 'edit', column: doing }}
        onClose={jest.fn()}
        onDelete={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId(TestIds.editStatus.position('done')));
    expect(mockUpdate).toHaveBeenCalledWith(project, 'doing', { afterColumnId: 'done' });
  });

  it('Add status keeps one Add button', async () => {
    const onClose = jest.fn();
    await render(
      <EditStatusSheet
        project={project}
        state={{ mode: 'add' }}
        onClose={onClose}
        onDelete={jest.fn()}
      />,
    );
    expect(screen.getByTestId(TestIds.editStatus.add)).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId(TestIds.editStatus.nameInput), 'QA');
    await fireEvent.press(screen.getByTestId(TestIds.editStatus.add));
    expect(mockAdd).toHaveBeenCalledWith(project, { name: 'QA', category: 'in_progress' }, 'done');
    expect(onClose).toHaveBeenCalled();
  });
});
