import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { useIsOnline } from '@/hooks/use-network';
import { useAuthStore } from '@/stores/auth';

import { ExportContent } from './export-content';
import { callExportData, downloadExport, ExportError } from '../data/export';
import { IES } from '../strings';

jest.mock('@/components/ui/sheet-queue', () => ({
  ...jest.requireActual('@/components/ui/sheet-queue'),
  runAfterSheetsClose: (fn: () => void) => fn(),
}));
jest.mock('@/hooks/use-network', () => ({ useIsOnline: jest.fn(() => true) }));
jest.mock('@/data/queries', () => ({
  useAllProjects: () => ({
    data: [
      {
        id: 'p1',
        name: 'Home',
        key: 'HOME',
        ownerId: 'me',
        memberIds: ['me'],
        archived: false,
      },
    ],
    loading: false,
    error: null,
  }),
}));
jest.mock('@/data/people', () => ({ usePublicPeople: () => ({}) }));
jest.mock('@/features/members/hooks/use-person-directory', () => ({
  usePersonDirectory: () => ({ get: (id: string) => ({ personId: id, name: id }) }),
}));
jest.mock('../data/export', () => {
  class MockExportError extends Error {
    kind: string;
    constructor(k: string) {
      super(k);
      this.kind = k;
    }
  }
  return {
    ExportError: MockExportError,
    callExportData: jest.fn(),
    clearExportCache: jest.fn(),
    downloadExport: jest.fn(),
    rewriteText: jest.fn(),
    saveExportToDevice: jest.fn(),
    shareExport: jest.fn(),
  };
});

const S = IES.p12;

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ pid: 'me' } as never);
});

describe('ExportContent (P12)', () => {
  it('switches help lines and shows JSON-only options with the rules note for the Owner', async () => {
    await render(<ExportContent scope="project" projectId="p1" fixedProject />);
    expect(screen.getByText(S.csvHelp)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.export.includeActivity)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.export.format('json')));
    expect(screen.getByText(S.jsonHelp)).toBeTruthy();
    expect(screen.getByTestId(TestIds.export.includeActivity)).toBeTruthy();
    expect(screen.getByText(`${S.footnote} ${S.rules}`)).toBeTruthy();
  });

  it('says what needs a connection when offline', async () => {
    (useIsOnline as jest.Mock).mockReturnValue(false);
    await render(<ExportContent scope="all" />);
    expect(screen.getByTestId(TestIds.export.offline)).toBeTruthy();
    expect(
      screen.getByText(`${S.everything} · ${IES.p12.projects.replace('{n}', '1')}`),
    ).toBeTruthy();
    (useIsOnline as jest.Mock).mockReturnValue(true);
  });

  it('shows the daily limit', async () => {
    (callExportData as jest.Mock).mockRejectedValue(new ExportError('daily_limit'));
    await render(<ExportContent scope="project" projectId="p1" fixedProject />);
    await act(async () => {
      fireEvent.press(screen.getByTestId(TestIds.export.start));
    });
    expect(await screen.findByTestId(TestIds.export.limit)).toBeTruthy();
    expect(callExportData).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'project', projectId: 'p1', format: 'csv' }),
    );
  });

  describe('for ticked tasks (KD-64)', () => {
    const selected = {
      tasks: [
        { projectId: 'p1', taskId: 'a' },
        { projectId: 'p2', taskId: 'b' },
      ],
      personIds: ['me'],
      notes: ['1 is skipped'],
    };

    it('says how many, asks nothing about archived tasks or rules, and sends just them', async () => {
      const onReady = jest.fn();
      (callExportData as jest.Mock).mockResolvedValue({
        exportId: 'e1',
        fileName: 'karyavali-2026-12-25.zip',
        size: 2048,
      });
      (downloadExport as jest.Mock).mockResolvedValue({ size: 2048 });
      await render(<ExportContent scope="tasks" selected={selected} onReady={onReady} />);
      expect(screen.getByText('2 tasks')).toBeTruthy();
      expect(screen.getByTestId(TestIds.export.note)).toHaveTextContent('1 is skipped');
      expect(screen.queryByTestId(TestIds.export.includeArchived)).toBeNull();
      await fireEvent.press(screen.getByTestId(TestIds.export.format('json')));
      expect(screen.getByText(S.footnote)).toBeTruthy();
      await act(async () => {
        fireEvent.press(screen.getByTestId(TestIds.export.start));
      });
      expect(await screen.findByTestId(TestIds.export.file)).toBeTruthy();
      expect(onReady).toHaveBeenCalledTimes(1);
      expect(callExportData).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'tasks', projectId: null, tasks: selected.tasks }),
      );
    });

    it('says so when one of them can not be seen any more', async () => {
      (callExportData as jest.Mock).mockRejectedValue(new ExportError('no_access'));
      await render(<ExportContent scope="tasks" selected={selected} />);
      await act(async () => {
        fireEvent.press(screen.getByTestId(TestIds.export.start));
      });
      expect(await screen.findByText(S.noAccess)).toBeTruthy();
    });
  });
});
