/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Text } from 'react-native';

import type { TaskDoc } from '@/data/types';
import { makeProject, makeTask } from '@/features/tasks/__fixtures__/tasks';
import { useAuthStore } from '@/stores/auth';

import { useBulkExport } from './use-bulk-export';
import { createSelection } from '../selection';

import type { BulkTask } from '../data/bulk-write';

type SheetProps = {
  open: boolean;
  selected: { tasks: unknown[]; personIds: string[]; notes: string[] };
  onReady(): void;
  onClose(): void;
};
let mockSheet: SheetProps;
jest.mock('@/features/import-export/components/export-sheet', () => ({
  ExportSheet: (p: SheetProps) => {
    mockSheet = p;
    return null;
  },
}));
jest.mock('../data/bulk-write', () => ({}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);

const home = makeProject({ memberIds: ['me', 'asha'] });
const item = (id: string, patch: Partial<TaskDoc> = {}): BulkTask => ({
  task: makeTask({ id, ...patch }),
  project: home,
  role: 'viewer',
});
const selection = createSelection();

function Harness({ items }: { items: readonly BulkTask[] }) {
  const file = useBulkExport({ items, selection });
  return (
    <>
      {file.allowed ? <Text testID="go" onPress={file.open} /> : null}
      {file.element}
    </>
  );
}
beforeEach(() => {
  useAuthStore.setState({ pid: 'me' });
});

it('exports the ticked tasks a Viewer sees, archived too, and says what is left out', async () => {
  const items = [
    item('a', { creatorId: 'ben', assigneeIds: ['cara'] }),
    item('b', { archived: true }),
    item('m', { kind: 'mirror' }),
  ];
  selection.setShown(items.map((i) => `${i.task.projectId}/${i.task.id}`));
  selection.selectAll();
  await render(<Harness items={items} />);
  await fireEvent.press(screen.getByTestId('go'));
  expect(mockSheet.open).toBe(true);
  expect(mockSheet.selected.tasks).toEqual([
    { projectId: home.id, taskId: 'a' },
    { projectId: home.id, taskId: 'b' },
  ]);
  expect(mockSheet.selected.personIds).toEqual(expect.arrayContaining(['ben', 'cara', 'asha']));
  expect(mockSheet.selected.notes).toEqual([expect.stringMatching(/^1 is skipped/)]);

  // Closed without a file: still ticked.
  await React.act(async () => mockSheet.onClose());
  expect(selection.store.getState().active).toBe(true);
  await fireEvent.press(screen.getByTestId('go'));
  await React.act(async () => {
    mockSheet.onReady();
    mockSheet.onClose();
  });
  expect(selection.store.getState().active).toBe(false);
});

it('is not there for Linked tasks only', async () => {
  await render(<Harness items={[item('m', { kind: 'mirror' })]} />);
  expect(screen.queryByTestId('go')).toBeNull();
});
